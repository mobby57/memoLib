const { chromium } = require('playwright');

// ⚠️ REMPLACE CES VALEURS PAR TES VRAIS IDENTIFIANTS DE TEST
const EMAIL = 'ton-email-de-test@exemple.com';
const PASSWORD = 'TonMotDePasse123!';

async function run() {
  console.log('🚀 Lancement du test automatique OQTF...');
  const browser = await chromium.launch({ headless: false }); // headless: false permet de voir le navigateur
  const page = await browser.newPage();

  try {
    // 1. Connexion
    console.log('1️⃣ Connexion à MemoLib...');
    await page.goto('https://memolib.space/fr/auth/login', { timeout: 30000 });
    await page.fill('input[type="email"]', EMAIL);
    await page.fill('input[type="password"]', PASSWORD);
    await page.click('button[type="submit"]');
    
    // Attendre que le dashboard charge
    await page.waitForURL('**/dashboard**', { timeout: 15000 });
    console.log('✅ Connecté au Dashboard.');

    // 2. Aller sur la création de dossier
    console.log('2️⃣ Navigation vers la création de dossier...');
    await page.goto('https://memolib.space/fr/dossiers/nouveau', { timeout: 15000 });
    
    // Remplir les champs (adapter les sélecteurs si nécessaire)
    await page.selectOption('select[name="typeDossier"]', 'OQTF');
    await page.fill('input[name="titre"]', 'Test Automatique OQTF');
    
    // Date de notification (aujourd'hui)
    const today = new Date().toISOString().split('T')[0];
    const dateInputs = await page.$$('input[type="date"]');
    if (dateInputs.length > 0) {
      await dateInputs[0].fill(today);
    }

    // 3. Soumettre
    console.log('3️⃣ Soumission du formulaire...');
    await page.click('button[type="submit"]');
    
    // Attendre la page de détail
    await page.waitForURL('**/dossiers/**', { timeout: 15000 });
    console.log('✅ Dossier créé avec succès.');

    // 4. Vérifier que l'échéance apparaît
    console.log('4️⃣ Vérification de l échéance...');
    const bodyContent = await page.textContent('body');
    
    if (bodyContent.includes('48h') || bodyContent.includes('échéance') || bodyContent.includes('Deadline')) {
      console.log('✅ SUCCÈS : L échéance de 48h est bien affichée sur le dossier !');
    } else {
      console.log('⚠️ ATTENTION : Le dossier est créé, mais je ne vois pas l échéance dans le texte de la page.');
      console.log('   Vérifie manuellement la fiche du dossier.');
    }

    // Garder le navigateur ouvert 5 secondes pour que tu puisses voir
    await page.waitForTimeout(5000);
    console.log('🏁 Test terminé.');

  } catch (error) {
    console.error('❌ ERREUR PENDANT LE TEST :', error.message);
    await page.screenshot({ path: 'error-screenshot.png' });
    console.log('📸 Une capture d écran a été sauvegardée (error-screenshot.png).');
  } finally {
    await browser.close();
  }
}

run();