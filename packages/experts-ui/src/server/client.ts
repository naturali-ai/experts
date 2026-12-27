import { NaturaliClient } from '@naturali/sdk';

/** Sends one request to naturali; the global `fetch` fits. */
export type NaturaliFetch = (request: Request) => Promise<Response>;

/** A naturali client that acts on `token`, the project key or a person's access token. */
export type ClientFor = (token: string) => NaturaliClient;

/** The only place the package builds a naturali client, so every call goes through `fetch`. */
export const createClientFor =
  (fetch: NaturaliFetch | undefined): ClientFor =>
  (token) => {
    const client = new NaturaliClient({ token });
    // Unset, the client looks the global `fetch` up at each call.
    if (fetch) client.http.setConfig({ fetch: (input, init) => fetch(new Request(input, init)) });
    return client;
  };
