import { test, expect } from "@playwright/test";

test.describe("E2E - Bypass Authentification", () => {
  test("Le header x-e2e-user est injecte correctement", async ({ request }) => {
    // Simplement faire un appel à une route protégée pour voir si le bypass fonctionne
    // Si le bypass ne fonctionne pas, on recevra une 401
    
    const response = await request.get("/api/tenants");
    
    // On peut avoir 200, 404 (route n'existe pas) ou 403 (tenant non trouvé)
    // Mais PAS 401 (unauthorized) car le bypass devrait nous authentifier
    console.log("Status:", response.status());
    console.log("Response:", await response.text());
    
    expect(response.status()).not.toBe(401);
  });

  test("Accès à la page d'accueil sans authentification", async ({ page }) => {
    // Naviguer vers la page d'accueil (devrait être accessible)
    const response = await page.goto("/");
    
    expect(response?.status()).toBeLessThan(400);
  });
});
