/** The wire shapes of the handler's `services` routes, read by the browser. */

/** A service the person connects their account at, and whether they did. */
export type ServiceView = {
  id: string;
  name: string;
  description?: string;
  /** Whether the Expert's tools can reach the service as the person. */
  connected: boolean;
  connected_at: string | null;
};

/**
 * Why a connection did not complete, in `?service_error=` on the return:
 * `SERVICE_CONNECT_EXPIRED` (the flow expired or another browser returned),
 * `SERVICE_CONNECT_DENIED` (the person did not allow it at the service) and
 * `SERVICE_CONNECT_UNAVAILABLE` (anything else).
 */
export const SERVICE_CONNECT_ERRORS = [
  'SERVICE_CONNECT_EXPIRED',
  'SERVICE_CONNECT_DENIED',
  'SERVICE_CONNECT_UNAVAILABLE',
] as const;

export type ServiceConnectError = (typeof SERVICE_CONNECT_ERRORS)[number];
