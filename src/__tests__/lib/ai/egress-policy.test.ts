/**
 * Garde-fou "IA locale uniquement": aucune donnée ne doit partir vers un fournisseur
 * IA cloud sauf si MEMOLIB_AI_ALLOW_CLOUD=true, et jamais pour un dossier confidentiel.
 *
 * On intercepte fetch() et on vérifie les hôtes réellement contactés.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('@/lib/billing/cost-guard', () => ({
  checkAICostBudget: vi.fn(async () => ({ allowed: true, currentCost: 0, limit: 100 })),
  recordAIUsage: vi.fn(async () => undefined),
  estimateCost: vi.fn(() => 0),
  selectOptimalProvider: vi.fn(async () => 'cloud'),
  AI_COSTS: {},
}));
vi.mock('@/lib/ai/ai-cache', () => ({
  getCachedResponse: vi.fn(async () => ({ hit: false })),
  setCachedResponse: vi.fn(async () => undefined),
  getCacheStats: vi.fn(async () => ({})),
}));
vi.mock('@/lib/logger', () => ({
  logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn() },
}));

const CLOUD_HOSTS = ['api.openai.com', 'api.mistral.ai', 'api.anthropic.com', 'neon.test', 'azure.test'];
const OLLAMA_URL = 'http://ollama.local:11434';

let calledUrls: string[] = [];
let ollamaUp = false;

function fakeFetch(input: RequestInfo | URL): Promise<Response> {
  const url = String(input);
  calledUrls.push(url);
  if (url.startsWith(OLLAMA_URL)) {
    if (!ollamaUp) return Promise.reject(new Error('ECONNREFUSED'));
    const body = url.endsWith('/api/tags')
      ? { models: [] }
      : url.endsWith('/api/chat')
        ? { message: { content: 'réponse locale' } }
        : { response: 'réponse locale' };
    return Promise.resolve(new Response(JSON.stringify(body), { status: 200 }));
  }
  const body = url.includes('/messages')
    ? { content: [{ text: 'réponse cloud' }], usage: {} }
    : { choices: [{ message: { content: 'réponse cloud' } }], usage: {} };
  return Promise.resolve(new Response(JSON.stringify(body), { status: 200 }));
}

const cloudCalls = () => calledUrls.filter(url => CLOUD_HOSTS.some(host => url.includes(host)));

function configureEnv(allowCloud: boolean) {
  vi.stubEnv('MEMOLIB_AI_ALLOW_CLOUD', allowCloud ? 'true' : '');
  vi.stubEnv('MISTRAL_API_KEY', 'mistral-test-key');
  vi.stubEnv('OPENAI_API_KEY', 'openai-test-key');
  vi.stubEnv('ANTHROPIC_API_KEY', 'anthropic-test-key');
  vi.stubEnv('NEON_AI_GATEWAY_BASE_URL', 'https://neon.test');
  vi.stubEnv('NEON_AI_GATEWAY_TOKEN', 'neon-test-token');
  vi.stubEnv('AZURE_OPENAI_ENDPOINT', 'https://azure.test');
  vi.stubEnv('AZURE_OPENAI_API_KEY', 'azure-test-key');
  vi.stubEnv('AZURE_OPENAI_DEPLOYMENT', 'gpt');
  vi.stubEnv('OLLAMA_BASE_URL', OLLAMA_URL);
  vi.stubEnv('AI_PREFERRED_PROVIDER', '');
}

beforeEach(() => {
  calledUrls = [];
  ollamaUp = false;
  vi.resetModules(); // les clients lisent les clés au chargement du module
  vi.stubGlobal('fetch', vi.fn(fakeFetch));
});

afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

describe('Mode IA local uniquement (par défaut)', () => {
  beforeEach(() => configureEnv(false));

  it('bloque le cloud même quand toutes les clés sont configurées', async () => {
    const { isCloudAIAllowed } = await import('@/lib/ai/egress-policy');
    const { cloudAI } = await import('@/lib/ai/cloud-providers');
    const { neonAI } = await import('@/lib/ai/neon-ai-gateway');

    expect(isCloudAIAllowed()).toBe(false);
    expect(await cloudAI.isAvailable()).toBe(false);
    expect(await neonAI.isAvailable()).toBe(false);
  });

  it('refuse les appels directs aux clients cloud sans toucher au réseau', async () => {
    const { cloudAI } = await import('@/lib/ai/cloud-providers');
    const { neonAI } = await import('@/lib/ai/neon-ai-gateway');

    await expect(cloudAI.generate('Dossier de M. Benali')).rejects.toThrow();
    await expect(neonAI.generate('Dossier de M. Benali')).rejects.toThrow(/IA cloud bloquée/);
    await expect(neonAI.generateEmbeddings('texte')).rejects.toThrow(/IA cloud bloquée/);
    expect(await neonAI.listModels()).toEqual([]);
    expect(cloudCalls()).toEqual([]);
  });

  it('utilise Ollama et ne contacte aucun cloud dans generateWithCostControl', async () => {
    ollamaUp = true;
    const { hybridAI } = await import('@/lib/ai/hybrid-client');

    const result = await hybridAI.generateWithCostControl('Résume ce dossier', 'tenant-1');
    expect(result.provider).toBe('ollama');
    expect(cloudCalls()).toEqual([]);
  });

  it('échoue sans repli cloud quand Ollama est indisponible', async () => {
    const { hybridAI } = await import('@/lib/ai/hybrid-client');

    await expect(hybridAI.generateWithCostControl('Résume ce dossier', 'tenant-1')).rejects.toThrow(
      /Aucun provider IA disponible/
    );
    expect(cloudCalls()).toEqual([]);
  });

  it('bloque Azure, OpenAI et Whisper dans le service multicanal', async () => {
    const { AIService } = await import('@/lib/multichannel/ai-processor');
    const service = new AIService() as unknown as {
      callOpenAI: (params: unknown) => Promise<unknown>;
      transcribeAudio: (url: string) => Promise<string>;
    };

    await expect(
      service.callOpenAI({ messages: [{ role: 'user', content: 'Mme Diallo' }], temperature: 0 })
    ).rejects.toThrow(/IA cloud bloquée/);
    expect(await service.transcribeAudio('https://files.test/audio.mp3')).toMatch(/mode local/);
    expect(cloudCalls()).toEqual([]);
    expect(calledUrls).not.toContain('https://files.test/audio.mp3'); // l'audio n'est même pas téléchargé
  });
});

describe('Cloud autorisé explicitement (MEMOLIB_AI_ALLOW_CLOUD=true)', () => {
  beforeEach(() => configureEnv(true));

  it('utilise le cloud quand Ollama est indisponible', async () => {
    const { hybridAI } = await import('@/lib/ai/hybrid-client');

    const result = await hybridAI.generateWithCostControl('Résume ce dossier', 'tenant-1');
    expect(result.response).toBe('réponse cloud');
    expect(cloudCalls().length).toBeGreaterThan(0);
  });

  it('reste local pour un dossier confidentiel (localOnly)', async () => {
    const { hybridAI } = await import('@/lib/ai/hybrid-client');

    await expect(
      hybridAI.generateWithCostControl('Résume ce dossier', 'tenant-1', undefined, { localOnly: true })
    ).rejects.toThrow(/Aucun provider IA disponible/);
    expect(cloudCalls()).toEqual([]);

    ollamaUp = true;
    const result = await hybridAI.generateWithCostControl('Résume', 'tenant-1', undefined, {
      localOnly: true,
    });
    expect(result.provider).toBe('ollama');
    expect(cloudCalls()).toEqual([]);
  });

  it('localOnly sur une requête ne bloque pas la requête suivante', async () => {
    const { hybridAI } = await import('@/lib/ai/hybrid-client');

    await hybridAI
      .generateWithCostControl('Confidentiel', 'tenant-1', undefined, { localOnly: true })
      .catch(() => undefined);
    const result = await hybridAI.generateWithCostControl('Normal', 'tenant-1');
    expect(result.response).toBe('réponse cloud');
  });
});
