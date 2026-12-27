import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Naturali } from '../src/server/naturali.js';
import { MAX_SHARED_REFRESHES, SHARED_REFRESH_MS, shareRefresh, sharedRefreshes } from '../src/server/refreshes.js';
import { createExpertsHandler, type ExpertsConfig } from '../src/server/index.js';

const ORIGIN = 'https://app.example.com';

const base: ExpertsConfig = {
  apiKey: 'nat_sk_one',
  projectId: 'proj_1',
  sessionSecret: 's'.repeat(32),
  expertId: 'exp_1',
};

describe('refreshes shared by the handlers of a process', () => {
  let refreshes: { token: string; key: string | null }[];

  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date', 'setTimeout', 'clearTimeout'] });
    refreshes = [];
    vi.stubGlobal('fetch', async (request: Request) => {
      if (request.url.includes('/experts/')) {
        return Response.json({ generated: { agent_id: 'agt_1', actor_policy_id: 'pol_1' } });
      }
      if (request.url.endsWith('/verify')) {
        return Response.json({
          actor_id: 'actor_1',
          access_token: 'access_1',
          refresh_token: 'asrt_1',
          expires_in: 1,
        });
      }
      const body = (await request.json()) as { refresh_token: string };
      refreshes.push({ token: body.refresh_token, key: request.headers.get('authorization') });
      return Response.json({
        access_token: `access_of_${refreshes.length}`,
        refresh_token: `asrt_of_${refreshes.length}`,
        expires_in: 600,
      });
    });
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  const signIn = async (config: ExpertsConfig) => {
    const response = await createExpertsHandler(config).handler(
      new Request(`${ORIGIN}/api/experts/sign-in/verify`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: 'a@example.com', code: '1' }),
      }),
    );
    return response.headers.get('set-cookie')?.split(';')[0] ?? '';
  };

  const tokenAt = async (config: ExpertsConfig, cookie: string) => {
    const session = await createExpertsHandler(config).getSession(
      new Request(`${ORIGIN}/api/experts/session`, { headers: { cookie } }),
    );
    return session.signedIn ? session.accessToken : null;
  };

  it('a handler built again, on another key, spends a refresh token once', async () => {
    const cookie = await signIn(base);
    const rebuilt = { ...base, apiKey: 'nat_sk_two', signIn: { allowedEmails: ['a@example.com'] } };
    const tokens = await Promise.all([tokenAt(base, cookie), tokenAt(rebuilt, cookie)]);
    expect(refreshes).toHaveLength(1);
    expect(tokens).toEqual(['access_of_1', 'access_of_1']);
    // A request sent before the rotated cookie reached the browser.
    expect(await tokenAt(rebuilt, cookie)).toBe('access_of_1');
    expect(refreshes).toHaveLength(1);
  });

  it.each<[string, Partial<ExpertsConfig>]>([
    ['another session secret', { sessionSecret: 't'.repeat(32) }],
    ['another cookie name', { cookieName: 'other_session' }],
    ['another project', { projectId: 'proj_2' }],
  ])('%s shares none, even on the same token', async (_name, other) => {
    const elsewhere = { ...base, ...other };
    const [here, there] = [await signIn(base), await signIn(elsewhere)];
    expect(await tokenAt(base, here)).toBe('access_of_1');
    expect(await tokenAt(elsewhere, there)).toBe('access_of_2');
    expect(refreshes.map(({ token }) => token)).toEqual(['asrt_1', 'asrt_1']);
  });

  const outcome = async (): ReturnType<Naturali['refresh']> => ({
    ok: true,
    value: {
      actorId: 'actor_1',
      accessToken: 'access_x',
      refreshToken: 'asrt_x',
      expiresIn: 600,
      refreshExpiresAt: null,
    },
  });
  const share = (refreshToken: string) =>
    shareRefresh({
      scope: { secret: 'secret-value', cookieName: 'c', projectId: 'proj_1' },
      actorId: 'actor_1',
      refreshToken,
      run: outcome,
    });

  it('an entry leaves on its own when its time is over', async () => {
    await share('asrt_1');
    expect(sharedRefreshes.size).toBe(1);
    vi.advanceTimersByTime(SHARED_REFRESH_MS - 1);
    expect(sharedRefreshes.size).toBe(1);
    vi.advanceTimersByTime(1);
    expect(sharedRefreshes.size).toBe(0);
  });

  it('holds a bounded number, and its keys name no secret or token', async () => {
    for (let n = 0; n < MAX_SHARED_REFRESHES + 5; n += 1) await share(`asrt_${n}`);
    expect(sharedRefreshes.size).toBe(MAX_SHARED_REFRESHES);
    const keys = [...sharedRefreshes.keys()].join(' ');
    expect(keys).not.toContain('asrt_');
    expect(keys).not.toContain('secret-value');
  });
});
