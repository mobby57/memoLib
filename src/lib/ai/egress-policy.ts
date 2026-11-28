/**
 * Politique de sortie des données vers les IA externes.
 *
 * Par défaut, AUCUNE donnée ne part vers un fournisseur IA cloud (OpenAI, Mistral,
 * Anthropic, Azure OpenAI, Neon AI Gateway). Seule l'IA locale (Ollama) est utilisée.
 *
 * Le cloud n'est autorisé que si MEMOLIB_AI_ALLOW_CLOUD=true est défini explicitement,
 * et jamais pour un dossier en mode confidentiel (option `localOnly` par requête).
 *
 * Raison: secret professionnel (art. 66-5 loi 1971) et guide CNB IA de mars 2026.
 */

export class CloudAIBlockedError extends Error {
  constructor(provider: string) {
    super(
      `IA cloud bloquée (${provider}) : mode local uniquement. ` +
        'Définissez MEMOLIB_AI_ALLOW_CLOUD=true pour autoriser explicitement le cloud.'
    );
    this.name = 'CloudAIBlockedError';
  }
}

/** Lu à chaque appel pour que le changement d'environnement soit pris en compte sans cache. */
export function isCloudAIAllowed(): boolean {
  return process.env.MEMOLIB_AI_ALLOW_CLOUD === 'true';
}

/** À appeler juste avant tout appel réseau vers un fournisseur IA cloud. */
export function assertCloudAIAllowed(provider: string): void {
  if (!isCloudAIAllowed()) {
    throw new CloudAIBlockedError(provider);
  }
}
