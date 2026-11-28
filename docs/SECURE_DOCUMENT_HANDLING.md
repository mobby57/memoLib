# Traitement des documents sensibles

## Comportement des nouveaux dépôts

- Les routes de dépôt chiffrent les fichiers avec AES-256-GCM avant leur stockage.
- Avec `BLOB_READ_WRITE_TOKEN`, les objets sont privés dans Vercel Blob. En production sans Blob, `VAULT_STORAGE_ROOT` doit désigner un stockage persistant; sinon le dépôt est refusé.
- Le téléchargement passe par une route authentifiée et tenant-scopée. Aucun URL Blob n'est remis au navigateur; la réponse n'est créée qu'à la demande explicite.
- Le bouton de suppression demande une confirmation humaine. L'API supprime l'objet avant sa ligne `Document` et conserve une trace d'audit minimale. Un document lié à une preuve n'est pas supprimé par ce parcours.
- Les données OCR/extraites ne sont plus produites par les routes de dépôt.

## Traitements suspendus

- `/api/ai/extract` et `/api/ocr/extract` répondent `503` jusqu'à validation d'un traitement local.
- L'ingestion email contenant des pièces jointes, du MIME brut ou un payload brut répond `503` avant toute persistance. Les emails sans pièce jointe restent soumis à leur flux existant.
- Aucune purge automatique par ancienneté n'est activée; la règle d'expiration est différée tant que les catégories sensibles ne sont pas définies.

## Configuration et limites

- `ENCRYPTION_MASTER_KEY` est obligatoire pour tout nouveau dépôt; en son absence, le stockage échoue sans repli en clair.
- En production, configurer `BLOB_READ_WRITE_TOKEN` pour le Blob privé ou `VAULT_STORAGE_ROOT` pour un stockage persistant chiffré.
- La clé est actuellement une clé maître d'application partagée; la suppression d'un objet ne détruit pas les copies éventuelles conservées par les sauvegardes ou le fournisseur.
- Ces changements ne migrent ni ne révoquent les anciens fichiers publics ou locaux en clair. Il faut inventorier et traiter ces objets séparément avant toute promesse couvrant les documents déjà déposés.
- L'IA documentaire est volontairement indisponible; ce changement ne prétend donc pas livrer le classement automatique.
