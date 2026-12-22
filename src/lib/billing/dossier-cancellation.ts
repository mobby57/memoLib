import { randomUUID } from 'node:crypto';
// Memes objets que Prisma.join / Prisma.sql / Prisma.raw / Prisma.empty (alias du namespace Prisma).
// Importes depuis le runtime car le module ambiant src/types/prisma.d.ts declare Prisma comme type seulement.
import { empty as sqlEmpty, join as sqlJoin, raw as sqlRaw, sqltag as sql } from '@prisma/client/runtime/library';
import { withTenantContextTransaction } from '@/lib/prisma';

/** Delai maximal entre la facturation (billedAt) et l'annulation pour obtenir un credit. */
export const CREDIT_WINDOW_DAYS = 14;

/** Statut d'un dossier annule. Etat final : voir BillingLedger (DOSSIER_CANCELLED), source de verite. */
export const CANCELLED_STATUS = 'ANNULE';

export type CreditDenialReason = 'not-billed' | 'content-delivered' | 'window-expired';

export type CancelDossierResult =
  | {
      status: 'cancelled';
      /** Identifiant du credit emis, ou null si le dossier n'y a pas droit (voir denialReason). */
      creditId: string | null;
      denialReason: CreditDenialReason | null;
      /** Cles de stockage des documents supprimes en base : l'appelant doit purger ces objets apres le commit. */
      purgedStorageKeys: string[];
      /** Documents conserves car references par une preuve (Proof). */
      retainedDocuments: number;
      clientAnonymized: boolean;
    }
  | { status: 'already-cancelled' }
  | { status: 'not-found' };

type DossierRow = {
  id: string;
  clientId: string;
  statut: string;
  billedAt: Date | null;
  clientCompletedAt: Date | null;
};

/** Colonnes personnelles de Client absentes de certains historiques de migrations : effacees si elles existent. */
const OPTIONAL_CLIENT_COLUMNS = ['profession', 'situationFamiliale'] as const;

/**
 * Annule un dossier suivi (jamais de suppression), emet un credit s'il y a droit, et anonymise les donnees
 * personnelles du client. Tout se fait dans une seule transaction, sous le contexte du cabinet (RLS).
 *
 * Droit au credit, toutes conditions requises :
 *  - le dossier a ete facture (billedAt renseigne) ;
 *  - aucun contenu n'a ete livre a l'avocat : le client n'a pas soumis son formulaire (clientCompletedAt nul)
 *    et le dossier n'a aucun document. Une fois le contenu livre, il peut etre lu, telecharge ou imprime sans
 *    trace fiable : l'annulation ne rend alors plus de credit (sinon : recevoir, imprimer, annuler, ne pas payer) ;
 *  - l'annulation a lieu au plus CREDIT_WINDOW_DAYS jours apres billedAt.
 *
 * ATTENTION : aujourd'hui billDossierUsage ne facture qu'apres la soumission du formulaire (clientCompletedAt).
 * Un dossier facture est donc toujours « livre » et ne donne pas de credit. Le credit ne devient atteignable que si
 * la facturation (ou la reservation d'une unite) a lieu a la generation du dossier, avant toute livraison.
 *
 * Garde-fous :
 *  - l'annulation est enregistree dans BillingLedger (ajout seul) : une seconde annulation du meme dossier renvoie
 *    'already-cancelled' meme si son statut a ete modifie ensuite ;
 *  - un seul credit par dossier d'origine (contrainte unique en base) ;
 *  - la ligne du dossier est verrouillee (FOR UPDATE) : deux annulations simultanees ne peuvent pas toutes deux emettre.
 *
 * Non couvert ici : plafond de credits par cabinet (tache 5), reactivation d'un dossier annule via PATCH,
 * reconnaissance d'un client qui revient apres anonymisation, compte utilisateur (User) lie au client.
 */
export async function cancelDossier(params: {
  dossierId: string;
  tenantId: string;
  actorUserId: string | null;
  now?: Date;
}): Promise<CancelDossierResult> {
  const { dossierId, tenantId, actorUserId } = params;
  const now = params.now ?? new Date();

  return withTenantContextTransaction(tenantId, async tx => {
    const [dossier] = await tx.$queryRaw<DossierRow[]>`
      SELECT "id", "clientId", "statut", "billedAt", "clientCompletedAt"
      FROM "Dossier"
      WHERE "id" = ${dossierId} AND "tenantId" = ${tenantId}
      FOR UPDATE`;
    if (!dossier) return { status: 'not-found' as const };

    const alreadyCancelled = await tx.$queryRaw<unknown[]>`
      SELECT 1 FROM "BillingLedger"
      WHERE "tenantId" = ${tenantId} AND "dossierId" = ${dossierId} AND "event" = 'DOSSIER_CANCELLED'
      LIMIT 1`;
    if (alreadyCancelled.length > 0) return { status: 'already-cancelled' as const };

    const denialReason = await creditDenialReason(tx, dossier, tenantId, now);

    // Donnees personnelles du dossier.
    await tx.$executeRaw`
      UPDATE "Dossier"
      SET "statut" = ${CANCELLED_STATUS},
          "objet" = 'Dossier annule',
          "clientNom" = NULL, "clientPrenom" = NULL, "clientAdresse" = NULL, "recitClient" = NULL,
          "description" = NULL, "notes" = NULL,
          "updatedAt" = ${now}
      WHERE "id" = ${dossierId} AND "tenantId" = ${tenantId}`;

    // Documents sans preuve rattachee : supprimes en base, objets a purger par l'appelant.
    const removable = await tx.$queryRaw<Array<{ id: string; storageKey: string }>>`
      SELECT d."id", d."storageKey" FROM "Document" d
      WHERE d."dossierId" = ${dossierId} AND d."tenantId" = ${tenantId}
        AND NOT EXISTS (SELECT 1 FROM "Proof" p WHERE p."documentId" = d."id")`;
    if (removable.length > 0) {
      await tx.$executeRaw`
        DELETE FROM "Document"
        WHERE "tenantId" = ${tenantId} AND "id" IN (${sqlJoin(removable.map(d => d.id))})`;
    }
    const [{ n: retained }] = await tx.$queryRaw<Array<{ n: bigint }>>`
      SELECT COUNT(*) AS n FROM "Document" WHERE "dossierId" = ${dossierId} AND "tenantId" = ${tenantId}`;

    const clientAnonymized = await anonymizeClientIfUnshared(tx, tenantId, dossier.clientId, dossierId);

    await insertLedger(tx, tenantId, 'DOSSIER_CANCELLED', dossierId, null, actorUserId, {
      retainedDocuments: Number(retained),
      purgedDocuments: removable.length,
      clientAnonymized,
    });

    let creditId: string | null = null;
    if (denialReason === null) {
      const [credit] = await tx.$queryRaw<Array<{ id: string }>>`
        INSERT INTO "BillingCredit" ("id", "tenantId", "sourceDossierId")
        VALUES (${randomUUID()}, ${tenantId}, ${dossierId})
        ON CONFLICT ("tenantId", "sourceDossierId") DO NOTHING
        RETURNING "id"`;
      creditId = credit?.id ?? null;
      if (creditId) {
        await insertLedger(tx, tenantId, 'CREDIT_ISSUED', dossierId, creditId, actorUserId, null);
      }
    } else {
      await insertLedger(tx, tenantId, 'CREDIT_DENIED', dossierId, null, actorUserId, { reason: denialReason });
    }

    return {
      status: 'cancelled' as const,
      creditId,
      denialReason,
      purgedStorageKeys: removable.map(d => d.storageKey),
      retainedDocuments: Number(retained),
      clientAnonymized,
    };
  });
}

type Tx = Parameters<Parameters<typeof withTenantContextTransaction>[1]>[0];

async function creditDenialReason(
  tx: Tx,
  dossier: DossierRow,
  tenantId: string,
  now: Date
): Promise<CreditDenialReason | null> {
  if (!dossier.billedAt) return 'not-billed';

  // Contenu livre a l'avocat : formulaire soumis par le client, ou au moins un document. A partir de la, le
  // dossier peut avoir ete lu, telecharge, exporte ou imprime sans que MemoLib puisse le detecter : plus de credit.
  if (dossier.clientCompletedAt) return 'content-delivered';
  const [{ n }] = await tx.$queryRaw<Array<{ n: bigint }>>`
    SELECT COUNT(*) AS n FROM "Document" WHERE "dossierId" = ${dossier.id} AND "tenantId" = ${tenantId}`;
  if (Number(n) > 0) return 'content-delivered';

  const ageMs = now.getTime() - dossier.billedAt.getTime();
  if (ageMs > CREDIT_WINDOW_DAYS * 24 * 60 * 60 * 1000) return 'window-expired';
  return null;
}

/**
 * Anonymise le client seulement s'il n'est lie a aucun autre dossier, aucune facture et aucun document
 * (un client peut avoir plusieurs dossiers ; les factures relevent des obligations comptables).
 */
async function anonymizeClientIfUnshared(
  tx: Tx,
  tenantId: string,
  clientId: string,
  cancelledDossierId: string
): Promise<boolean> {
  const [{ n }] = await tx.$queryRaw<Array<{ n: bigint }>>`
    SELECT (
      (SELECT COUNT(*) FROM "Dossier" WHERE "clientId" = ${clientId} AND "tenantId" = ${tenantId}
         AND "id" <> ${cancelledDossierId})
      + (SELECT COUNT(*) FROM "Facture" WHERE "clientId" = ${clientId} AND "tenantId" = ${tenantId})
      + (SELECT COUNT(*) FROM "Document" WHERE "clientId" = ${clientId} AND "tenantId" = ${tenantId})
    ) AS n`;
  if (Number(n) > 0) return false;

  const present = await tx.$queryRaw<Array<{ column_name: string }>>`
    SELECT "column_name" FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'Client'
      AND "column_name" IN (${sqlJoin([...OPTIONAL_CLIENT_COLUMNS])})`;
  const optional = present.map(c => sql`${sqlRaw(`"${c.column_name}"`)} = NULL`);

  await tx.$executeRaw`
    UPDATE "Client"
    SET "firstName" = 'Anonyme', "lastName" = 'Anonyme',
        "email" = ${`anonyme-${clientId}@anonymise.invalid`},
        "status" = 'anonymise',
        "civilite" = NULL, "nomNaissance" = NULL, "prenomUsuel" = NULL, "emailSecondaire" = NULL,
        "phone" = NULL, "phoneSecondaire" = NULL, "telephoneUrgence" = NULL,
        "dateOfBirth" = NULL, "lieuNaissance" = NULL, "nationality" = NULL, "nationaliteOrigine" = NULL,
        "address" = NULL, "codePostal" = NULL, "ville" = NULL,
        "passportNumber" = NULL, "passportExpiry" = NULL, "passportCountry" = NULL
        ${optional.length > 0 ? sql`, ${sqlJoin(optional)}` : sqlEmpty},
        "updatedAt" = NOW()
    WHERE "id" = ${clientId} AND "tenantId" = ${tenantId}`;
  return true;
}

async function insertLedger(
  tx: Tx,
  tenantId: string,
  event: 'DOSSIER_CANCELLED' | 'CREDIT_ISSUED' | 'CREDIT_DENIED',
  dossierId: string,
  creditId: string | null,
  actorUserId: string | null,
  detail: Record<string, unknown> | null
): Promise<void> {
  // detail ne contient que des compteurs et des raisons : jamais de donnee personnelle.
  const json = detail ? JSON.stringify(detail) : null;
  await tx.$executeRaw`
    INSERT INTO "BillingLedger" ("id", "tenantId", "event", "dossierId", "creditId", "actorUserId", "detail")
    VALUES (${randomUUID()}, ${tenantId}, ${event}, ${dossierId}, ${creditId}, ${actorUserId},
            ${json}::jsonb)`;
}
