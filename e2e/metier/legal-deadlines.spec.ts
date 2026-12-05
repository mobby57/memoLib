import { test, expect } from "@playwright/test";

test.describe("L1 - Delais Legaux CESEDA", () => {
  test("Le dossier OQTF genere bien une echeance a 48h", async ({ request }) => {
    // On utilise l'UUID valide du client injecté par le seed
    // Format A: clientId + titre + type
    const response = await request.post("/api/dossiers", {
      data: {
        clientId: "f47ac10b-58cc-4372-a567-0e02b2c3d479",
        titre: "Test E2E - OQTF " + Date.now(),
        type: "OQTF",
        description: "Dossier de test automatisé pour vérifier les 48h de délai OQTF",
      }
    });

    if (response.status() !== 201 && response.status() !== 200) {
        const errorBody = await response.text();
        console.log("❌ Erreur API lors de la creation :", errorBody);
    }

    expect([200, 201]).toContain(response.status());
    
    if (response.status() === 201 || response.status() === 200) {
      const body = await response.json();
      const dossierId = body.id;
      
      // Verification de la deadline
      const deadlineRes = await request.get(`/api/legal-deadlines?dossierId=${dossierId}`);
      
      if (deadlineRes.status() !== 200) {
          console.log("❌ API LegalDeadlines non trouvee ou erreur :", deadlineRes.status());
      }
      
      expect(deadlineRes.status()).toBe(200);
      
      const { deadlines } = await deadlineRes.json();
      expect(deadlines.length).toBeGreaterThan(0);
      
      const dueDate = new Date(deadlines[0].dueDate);
      const now = new Date();
      const diffHours = (dueDate.getTime() - now.getTime()) / (1000 * 60 * 60);
      
      // La deadline doit etre a J+2 (entre 47h et 49h)
      expect(diffHours).toBeGreaterThan(47);
      expect(diffHours).toBeLessThan(49);
    }
  });
});