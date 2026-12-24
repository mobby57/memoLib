import { describe, it, expect } from 'vitest';
import { GET, POST } from '../../../app/api/emails/fetch/route';

describe('/api/emails/fetch (désactivée)', () => {
  it('POST répond 410 sans lire de session ni de boîte mail', async () => {
    const res = await POST();
    expect(res.status).toBe(410);
    expect(await res.json()).toMatchObject({ error: 'gone' });
  });

  it('GET répond 410', async () => {
    const res = await GET();
    expect(res.status).toBe(410);
  });
});
