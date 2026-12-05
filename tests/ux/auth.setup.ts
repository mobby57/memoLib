import { clerkSetup } from '@clerk/testing/playwright';
import { test as setup } from '@playwright/test';
import path from 'path';
import https from 'https';

setup.describe.configure({ mode: 'serial' });

setup('global setup', async ({}) => {
  await clerkSetup();
});

const authFile = path.join(__dirname, '.auth/user.json');

/**
 * Create an impersonation token via Clerk Backend API
 * This is much faster and more reliable than UI-based auth for E2E tests
 */
function clerkRequest(method, path, body = null) {
  return new Promise((resolve, reject) => {
    const CLERK_SECRET_KEY = process.env.CLERK_SECRET_KEY;
    if (!CLERK_SECRET_KEY) {
      reject(new Error('CLERK_SECRET_KEY not set'));
      return;
    }

    const options = {
      hostname: 'api.clerk.com',
      port: 443,
      path: path,
      method: method,
      headers: {
        'Authorization': `Bearer ${CLERK_SECRET_KEY}`,
        'Content-Type': 'application/json',
      },
    };

    const req = https.request(options, (res) => {
      let data = '';
      res.on('data', (chunk) => { data += chunk; });
      res.on('end', () => {
        try {
          const json = data ? JSON.parse(data) : {};
          resolve({ status: res.statusCode, body: json });
        } catch (e) {
          reject(new Error(`Invalid JSON response: ${data}`));
        }
      });
    });

    req.on('error', reject);
    if (body) req.write(JSON.stringify(body));
    req.end();
  });
}

/**
 * Get or create an impersonation session for E2E tests
 */
async function getClerkImpersonationUrl(email) {
  try {
    console.log(`\n🔑 Creating Clerk impersonation token for ${email}...`);
    
    // Step 1: Find the user by email
    const listRes = await clerkRequest('GET', `/v1/users?email_address=${encodeURIComponent(email)}`);
    if (listRes.status !== 200 || !listRes.body.data || listRes.body.data.length === 0) {
      throw new Error(`User ${email} not found in Clerk`);
    }

    const userId = listRes.body.data[0].id;
    console.log(`  ✓ Found user: ${userId}`);

    // Step 2: Create an actor token for impersonation
    const actorRes = await clerkRequest('POST', `/v1/actor_tokens`, {
      user_id: userId,
      expires_in: 3600, // 1 hour
    });

    if (actorRes.status !== 201 && actorRes.status !== 200) {
      throw new Error(`Failed to create actor token: ${actorRes.status}`);
    }

    const token = actorRes.body.token;
    console.log(`  ✓ Created impersonation token`);

    // The token is a one-time-use sign-in link
    return { token, userId };
  } catch (error) {
    console.error(`\n❌ Impersonation setup failed: ${error.message}`);
    throw error;
  }
}

setup('authenticate', async ({ page, context }) => {
  const email = process.env.TEST_EMAIL;

  if (!email) {
    console.warn('⚠️ TEST_EMAIL not set — skipping auth');
    setup.skip();
    return;
  }

  try {
    // Get impersonation token
    const { token } = await getClerkImpersonationUrl(email);

    // Navigate to the app with the impersonation token
    console.log(`\n🔓 Navigating with impersonation token...`);
    await page.goto(`/fr?clerk_actor_token=${token}`);
    
    // Wait for page to load and redirect to authenticated state
    await page.waitForURL((url) => !url.toString().includes('clerk_actor_token'), { timeout: 10000 });
    console.log(`  ✓ Authenticated successfully`);

    // Save storage state for subsequent tests
    await context.storageState({ path: authFile });
    console.log(`✅ Session saved to ${authFile}`);

  } catch (error) {
    console.error(`\n❌ Authentication failed: ${error.message}`);
    // Don't fail the setup entirely - just log the error and let other tests try
    console.log('⚠️  Continuing without auth (some tests may fail)');
  }
});
