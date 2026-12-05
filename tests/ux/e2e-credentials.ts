/** Lit une variable d'environnement obligatoire pour les tests E2E (aucun secret dans le depot). */
export function requireEnv(name: string): string {
  const value = process.env[name];
  if (!value) {
    throw new Error(`${name} manquant : definissez-le dans votre environnement local (voir .env.example).`);
  }
  return value;
}