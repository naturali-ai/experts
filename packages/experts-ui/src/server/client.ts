import { NaturaliClient } from '@naturali/sdk';

/** Sends one request to naturali; the global `fetch` fits. */
export type NaturaliFetch = (request: Request) => Promise<Response>;

/** A naturali client that acts on `token`, the project key or a person's access token. */
export type ClientFor = (token: string) => NaturaliClient;

/** Runs `run` and says whether naturali answered `401` to a call bearing `token` meanwhile. */
export type WatchToken = <T>(token: string, run: () => Promise<T>) => Promise<{ value: T; refused: boolean }>;

/**
 * The only place the package builds a naturali client, so every call goes
 * through `fetch` and every `401` to a watched token is seen.
 */
export const createClients = (fetch: NaturaliFetch | undefined): { clientFor: ClientFor; watchToken: WatchToken } => {
  const watches = new Set<{ authorization: string; refused: boolean }>();
  const send = async (request: Request): Promise<Response> => {
    // Unset, the global `fetch` is looked up at each call.
    const response = await (fetch ?? globalThis.fetch)(request);
    if (response.status === 401) {
      const authorization = request.headers.get('authorization');
      for (const watch of watches) if (watch.authorization === authorization) watch.refused = true;
    }
    return response;
  };
  const clientFor: ClientFor = (token) => {
    const client = new NaturaliClient({ token });
    client.http.setConfig({ fetch: (input, init) => send(new Request(input, init)) });
    return client;
  };
  const watchToken: WatchToken = async (token, run) => {
    const watch = { authorization: `Bearer ${token}`, refused: false };
    watches.add(watch);
    try {
      const value = await run();
      return { value, refused: watch.refused };
    } finally {
      watches.delete(watch);
    }
  };
  return { clientFor, watchToken };
};
