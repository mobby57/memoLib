/**
 * Seed E2E enrichi â€” 2 tenants, 4 users, 3 clients, 3 dossiers, 1 deadline.
 * IDs deterministes, reutilisable par les tests Playwright.
 * Usage: npx tsx prisma/seed-e2e.ts
 */
const { PrismaClient } = require('@prisma/client');
const bcrypt = require('bcryptjs');

// Garde : ce seed ecrit des comptes avec un mot de passe connu. Il refuse
// toute cible autre que la base E2E locale, et force Prisma a l'utiliser
// (sans cela le client lirait la DATABASE_URL du fichier .env).
const E2E_URL = process.env.E2E_DATABASE_URL
  || process.env.DATABASE_URL
  || 'postgresql://postgres:postgres@127.0.0.1:55432/memolib_e2e';
(function assertE2eTarget(url) {
  let u;
  try { u = new URL(url); } catch { throw new Error('Seed E2E: URL de base illisible, arret.'); }
  const db = u.pathname.replace(/^\//, '');
  if (u.hostname !== '127.0.0.1' || u.port !== '55432' || db !== 'memolib_e2e') {
    throw new Error('Seed E2E: cible refusee (' + u.hostname + ':' + u.port + '/' + db + '). Attendu: 127.0.0.1:55432/memolib_e2e.');
  }
})(E2E_URL);

const prisma = new PrismaClient({ datasources: { db: { url: E2E_URL } } });

const IDS = {
  plan:   { basic: 'plan_e2e_basic', pro: 'plan_e2e_pro' },
  tenant: { t1: 'tenant_e2e_1', t2: 'tenant_e2e_2' },
  user: {
    lawyer1:    'user_lawyer_e2e',
    admin1:     'user_admin_e2e',
    lawyer2:    'user_lawyer_e2e_2',
    superadmin: 'user_superadmin_e2e',
    client1:    'user_client_e2e_1',
    client2:    'user_client_e2e_2',
  },
  client:  { c1: 'f47ac10b-58cc-4372-a567-0e02b2c3d479', c2: '22222222-2222-2222-2222-222222222222', c3: '33333333-3333-3333-3333-333333333333' },
  dossier: { d1: 'dossier_e2e_oqtf', d2: 'dossier_e2e_titre', d3: 'dossier_e2e_tenant2' },
  deadline:{ dl1: 'deadline_e2e_oqtf' },
};

async function main() {
  console.log('Seed E2E enrichi...');

  const planBasic = await prisma.plan.upsert({
    where: { id: IDS.plan.basic },
    update: {},
    create: {
      id: IDS.plan.basic, name: 'e2e-basic', displayName: 'E2E Basic',
      description: 'Plan E2E basique', priceMonthly: 0, priceYearly: 0,
      currency: 'EUR', isActive: true, updatedAt: new Date(),
    },
  });

  const planPro = await prisma.plan.upsert({
    where: { id: IDS.plan.pro },
    update: {},
    create: {
      id: IDS.plan.pro, name: 'e2e-pro', displayName: 'E2E Pro',
      description: 'Plan E2E complet', priceMonthly: 99, priceYearly: 990,
      currency: 'EUR', isActive: true, updatedAt: new Date(),
    },
  });
  console.log('  + 2 plans');

  const t1 = await prisma.tenant.upsert({
    where: { id: IDS.tenant.t1 }, update: {},
    create: {
      id: IDS.tenant.t1, name: 'Cabinet E2E Alpha',
      subdomain: 'cabinet-alpha', planId: planPro.id, status: 'active', updatedAt: new Date(),
    },
  });
  const t2 = await prisma.tenant.upsert({
    where: { id: IDS.tenant.t2 }, update: {},
    create: {
      id: IDS.tenant.t2, name: 'Cabinet E2E Beta',
      subdomain: 'cabinet-beta', planId: planBasic.id, status: 'active', updatedAt: new Date(),
    },
  });
  console.log('  + 2 tenants');

  const password = await bcrypt.hash('E2eP@ss123!', 12);

  await prisma.user.upsert({
    where: { email: 'avocat@memolib.local' },
    update: { password, tenantId: t1.id },
    create: {
      id: IDS.user.lawyer1, email: 'avocat@memolib.local', name: 'Avocat Alpha',
      password, role: 'AVOCAT', tenantId: t1.id, status: 'active',
      emailVerified: new Date(), updatedAt: new Date(),
    },
  });
  await prisma.user.upsert({
    where: { email: 'admin@memolib.local' },
    update: { password, tenantId: t1.id },
    create: {
      id: IDS.user.admin1, email: 'admin@memolib.local', name: 'Admin Alpha',
      password, role: 'ADMIN', tenantId: t1.id, status: 'active',
      emailVerified: new Date(), updatedAt: new Date(),
    },
  });
  await prisma.user.upsert({
    where: { email: 'avocat2@memolib.local' },
    update: { password, tenantId: t2.id },
    create: {
      id: IDS.user.lawyer2, email: 'avocat2@memolib.local', name: 'Avocat Beta',
      password, role: 'AVOCAT', tenantId: t2.id, status: 'active',
      emailVerified: new Date(), updatedAt: new Date(),
    },
  });
  await prisma.user.upsert({
    where: { email: 'superadmin@memolib.local' },
    update: { password },
    create: {
      id: IDS.user.superadmin, email: 'superadmin@memolib.local', name: 'Super Admin',
      password, role: 'SUPER_ADMIN', tenantId: null, status: 'active',
      emailVerified: new Date(), updatedAt: new Date(),
    },
  });
  console.log('  + 4 users');

  await prisma.client.upsert({
    where: { id: IDS.client.c1 }, update: {},
    create: {
      id: IDS.client.c1, tenantId: t1.id, firstName: 'Mohamed',
      lastName: 'BENALI', email: 'm.benali@email.com',
      phone: '+33612345678', status: 'actif', updatedAt: new Date(),
    },
  });
  await prisma.client.upsert({
    where: { id: IDS.client.c2 }, update: {},
    create: {
      id: IDS.client.c2, tenantId: t1.id, firstName: 'Jean',
      lastName: 'DUPONT', email: 'j.dupont@email.com',
      phone: '+33698765432', status: 'actif', updatedAt: new Date(),
    },
  });
  await prisma.client.upsert({
    where: { id: IDS.client.c3 }, update: {},
    create: {
      id: IDS.client.c3, tenantId: t2.id, firstName: 'Pierre',
      lastName: 'MARTIN', email: 'p.martin@email.com',
      phone: '+33611111111', status: 'actif', updatedAt: new Date(),
    },
  });
  console.log('  + 3 clients');

  // Utilisateurs CLIENT (scenarios cross-client N4, parcours invitation N1).
  // Chacun est lie a un client du tenant Alpha via clientId.
  await prisma.user.upsert({
    where: { email: 'client1@memolib.local' },
    update: { tenantId: t1.id, clientId: IDS.client.c1 },
    create: {
      id: IDS.user.client1, email: 'client1@memolib.local', name: 'Client Un',
      password, role: 'CLIENT', tenantId: t1.id, clientId: IDS.client.c1,
      status: 'active', emailVerified: new Date(), updatedAt: new Date(),
    },
  });
  await prisma.user.upsert({
    where: { email: 'client2@memolib.local' },
    update: { tenantId: t1.id, clientId: IDS.client.c2 },
    create: {
      id: IDS.user.client2, email: 'client2@memolib.local', name: 'Client Deux',
      password, role: 'CLIENT', tenantId: t1.id, clientId: IDS.client.c2,
      status: 'active', emailVerified: new Date(), updatedAt: new Date(),
    },
  });
  console.log('  + 2 users CLIENT');

  await prisma.dossier.upsert({
    where: { id: IDS.dossier.d1 }, update: {},
    create: {
      id: IDS.dossier.d1, numero: 'D-E2E-OQTF-001',
      tenantId: t1.id, clientId: IDS.client.c1,
      typeDossier: 'OQTF', articleCeseda: 'L.512-1',
      statut: 'en_cours', priorite: 'CRITIQUE', phase: 'instruction',
      dateCreation: new Date(), updatedAt: new Date(),
      dateEcheance: new Date(Date.now() + 2 * 24 * 60 * 60 * 1000),
    },
  });
  await prisma.dossier.upsert({
    where: { id: IDS.dossier.d2 }, update: {},
    create: {
      id: IDS.dossier.d2, numero: 'D-E2E-TITRE-002',
      tenantId: t1.id, clientId: IDS.client.c2,
      typeDossier: 'TITRE_SEJOUR',
      statut: 'en_cours', priorite: 'normale', phase: 'instruction',
      dateCreation: new Date(), updatedAt: new Date(),
      dateEcheance: new Date(Date.now() + 30 * 24 * 60 * 60 * 1000),
    },
  });
  await prisma.dossier.upsert({
    where: { id: IDS.dossier.d3 }, update: {},
    create: {
      id: IDS.dossier.d3, numero: 'D-E2E-BETA-001',
      tenantId: t2.id, clientId: IDS.client.c3,
      typeDossier: 'OQTF',
      statut: 'en_cours', priorite: 'normale', phase: 'instruction',
      dateCreation: new Date(), updatedAt: new Date(),
    },
  });
  console.log('  + 3 dossiers');

  try {
    const referenceDate = new Date();
    const dueDate = new Date(referenceDate.getTime() + 2 * 24 * 60 * 60 * 1000);
    await prisma.legalDeadline.upsert({
      where: { id: IDS.deadline.dl1 }, update: {},
      create: {
        id: IDS.deadline.dl1, tenantId: t1.id,
        dossierId: IDS.dossier.d1, clientId: IDS.client.c1,
        type: 'RECOURS_CONTENTIEUX', label: 'Recours TA contre OQTF 48h',
        description: 'Delai refere-liberte (L.512-1)',
        referenceDate, dueDate, status: 'PENDING',
        legalBasis: 'L.512-1', legalDays: 2, createdBy: IDS.user.lawyer1, updatedAt: new Date(),
      },
    });
    console.log('  + 1 deadline');
  } catch (e) {
    console.log('  ! deadline ignoree (' + (e.code || e.message) + ')');
  }

  console.log('');
  console.log('=== Seed E2E termine ===');
  console.log('Comptes (password: E2eP@ss123!) :');
  console.log('  avocat@memolib.local     -> user_lawyer_e2e    (AVOCAT tenant Alpha)');
  console.log('  admin@memolib.local      -> user_admin_e2e     (ADMIN  tenant Alpha)');
  console.log('  avocat2@memolib.local    -> user_lawyer_e2e_2  (AVOCAT tenant Beta)');
  console.log('  superadmin@memolib.local -> user_superadmin_e2e (SUPER_ADMIN)');
}

main()
  .catch((e) => { console.error('Seed failed:', e); process.exit(1); })
  .finally(async () => { await prisma.$disconnect(); });