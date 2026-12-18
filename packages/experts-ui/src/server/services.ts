import type { ServiceConnectError, ServiceView } from '../shared/services.js';
import { errorResponse, json } from './errors.js';
import { createFlowCookie, redirect, returnTo } from './flow.js';
import type { ConnectionRead, Naturali } from './naturali.js';
import { safeNext } from './oauthSignIn.js';
import type { Refusal } from './sdk.js';
import type { SessionResult } from './session.js';

/**
 * A service the signed-in person connects their account at, through an OAuth
 * client of the project without `identity`: the Expert's tools that use the
 * client reach the service as the person.
 */
export type ServiceProvider = {
  /** The route segment, such as `calendar`. */
  id: string;
  /** What the page calls it, such as `Calendar`. */
  name: string;
  /** The OAuth client (`oauc_…`) of the service. */
  oauthClientId: string;
  /** What connecting it lets the Expert do, shown under its name. */
  description?: string;
};

type Serve = (request: Request, params: Record<string, string>) => Promise<Response>;
type Actor = { actorId: string; accessToken: string };

const SERVICE_ID = /^[a-z0-9][a-z0-9_-]{0,31}$/;

export const validateServiceProviders = (services: ServiceProvider[]): void => {
  const seen = new Set<string>();
  for (const service of services) {
    if (!SERVICE_ID.test(service.id) || seen.has(service.id)) {
      throw new Error(`createExpertsHandler: service ids must be unique and match ${SERVICE_ID}.`);
    }
    if (!service.name || !service.oauthClientId) {
      throw new Error(
        `createExpertsHandler: service \`${service.id}\` needs \`name\` and \`oauthClientId\`.`,
      );
    }
    seen.add(service.id);
  }
};

const unavailable = () =>
  errorResponse({
    status: 502,
    code: 'SERVICE_CONNECT_UNAVAILABLE',
    message: 'Connected services are unavailable right now.',
  });

const serviceNotFound = () =>
  errorResponse({ status: 404, code: 'RESOURCE_NOT_FOUND', message: 'No such service.' });

const logged = (refusal: Refusal, what: string) => {
  console.error(`experts-ui: ${what} (${refusal.status} ${refusal.code})`);
  return unavailable();
};

const connectedOf = (connections: ConnectionRead[]) =>
  connections.find((connection) => connection.status === 'connected') ?? null;

/**
 * `services` lists the services and whether the person connected each;
 * `POST services/{service}/connect` answers where to send the browser, bound
 * to a flow cookie; naturali returns it to the callback, which goes back to
 * `next` with `service_connected` or `service_error`.
 * `POST services/{service}/disconnect` deletes the person's connections
 * through the service's client. Every naturali call carries the project key,
 * always for the signed-in person's own actor.
 */
export const createServiceRoutes = (args: {
  services: ServiceProvider[];
  naturali: Naturali;
  secret: string;
  cookieName: string;
  secureCookie: boolean;
  basePath: string;
  /** Where the browser returns to; `null` for the origin of `request.url`. */
  publicOrigin: string | null;
  getSession: (request: Request) => Promise<SessionResult>;
  withActor: (request: Request, run: (actor: Actor) => Promise<Response>) => Promise<Response>;
  readJson: (request: Request) => Promise<Record<string, unknown> | Response>;
}) => {
  const flowPath = `${args.basePath}/services`;
  const flows = createFlowCookie({
    secret: args.secret,
    name: `${args.cookieName}_service`,
    path: flowPath,
    secureCookie: args.secureCookie,
  });
  const byId = new Map(args.services.map((service) => [service.id, service]));
  const { naturali } = args;

  const list: Serve = (request) =>
    args.withActor(request, async (actor) => {
      const services: ServiceView[] = [];
      for (const service of args.services) {
        const connections = await naturali.listConnections({
          actorId: actor.actorId,
          oauthClientId: service.oauthClientId,
        });
        if (!connections.ok) {
          return logged(connections.refusal, `the ${service.id} connections could not be listed`);
        }
        const connected = connectedOf(connections.value);
        services.push({
          id: service.id,
          name: service.name,
          ...(service.description ? { description: service.description } : {}),
          connected: connected !== null,
          connected_at: connected ? (connected.connectedAt ?? connected.createdAt) : null,
        });
      }
      return json({ status: 200, body: { services } });
    });

  const start: Serve = async (request, params) => {
    const body = await args.readJson(request);
    if (body instanceof Response) return body;
    return args.withActor(request, async (actor) => {
      const service = byId.get(params.service ?? '');
      if (!service) return serviceNotFound();
      const url = new URL(request.url);
      const next = safeNext(typeof body.next === 'string' ? body.next : null);
      const nonce = crypto.randomUUID();
      const returnUrl = new URL(
        `${flowPath}/${service.id}/connect/callback`,
        args.publicOrigin ?? url.origin,
      );
      returnUrl.searchParams.set('nonce', nonce);
      const started = await naturali.startConnection({
        oauthClientId: service.oauthClientId,
        actorId: actor.actorId,
        returnUrl: returnUrl.toString(),
      });
      if (!started.ok) return logged(started.refusal, `naturali refused to connect ${service.id}`);
      return json({
        status: 200,
        body: { authorize_url: started.value },
        headers: {
          'Set-Cookie': await flows.set({ id: service.id, actorId: actor.actorId, nonce, next }),
        },
      });
    });
  };

  const callback: Serve = async (request, params) => {
    const url = new URL(request.url);
    const flow = await flows.read(request);
    const back = (param: string, value: string, setCookies: string[] = []) =>
      redirect(returnTo(url.origin, flow?.next ?? '/', param, value), [flows.clear(), ...setCookies]);
    const fail = (code: ServiceConnectError, setCookies?: string[]) =>
      back('service_error', code, setCookies);
    const service = byId.get(params.service ?? '');
    if (!flow || !service || flow.id !== service.id) return fail('SERVICE_CONNECT_EXPIRED');
    if (url.searchParams.get('nonce') !== flow.nonce) return fail('SERVICE_CONNECT_EXPIRED');
    const session = await args.getSession(request);
    const kept = session.setCookie ? [session.setCookie] : [];
    if (!session.signedIn || session.actorId !== flow.actorId) {
      return fail('SERVICE_CONNECT_EXPIRED', kept);
    }
    if (url.searchParams.get('status') !== 'connected') {
      const error = url.searchParams.get('error');
      if (error && error !== 'OAUTH_DENIED' && error !== 'access_denied') {
        console.error(`experts-ui: a ${service.id} connection failed (${error})`);
        return fail('SERVICE_CONNECT_UNAVAILABLE', kept);
      }
      return fail('SERVICE_CONNECT_DENIED', kept);
    }
    return back('service_connected', service.id, kept);
  };

  const disconnect: Serve = async (request, params) => {
    const body = await args.readJson(request);
    if (body instanceof Response) return body;
    return args.withActor(request, async (actor) => {
      const service = byId.get(params.service ?? '');
      if (!service) return serviceNotFound();
      const connections = await naturali.listConnections({
        actorId: actor.actorId,
        oauthClientId: service.oauthClientId,
      });
      if (!connections.ok) {
        return logged(connections.refusal, `the ${service.id} connections could not be listed`);
      }
      for (const connection of connections.value) {
        const deleted = await naturali.deleteConnection(connection.id);
        if (!deleted.ok && deleted.refusal.status !== 404) {
          return logged(deleted.refusal, `a ${service.id} connection could not be deleted`);
        }
      }
      return json({ status: 204 });
    });
  };

  return {
    services: { GET: list },
    'services/:service/connect': { POST: start },
    'services/:service/connect/callback': { GET: callback },
    'services/:service/disconnect': { POST: disconnect },
  } as Record<string, Partial<Record<string, Serve>>>;
};
