export const readCookie = (args: {
  request: Request;
  name: string;
}): string | null => {
  const header = args.request.headers.get('cookie');
  if (!header) return null;
  for (const part of header.split(';')) {
    const index = part.indexOf('=');
    if (index === -1) continue;
    if (part.slice(0, index).trim() === args.name) {
      return part.slice(index + 1).trim();
    }
  }
  return null;
};

/**
 * What browsers demand of a cookie by its name's prefix, whatever its case:
 * they drop one set, or cleared, any other way.
 */
export const prefixDemands = (name: string): { secure: boolean; rootPath: boolean } => ({
  secure: /^__(host|secure)-/i.test(name),
  rootPath: /^__host-/i.test(name),
});

/** Every cookie is written here, so the demands of its prefix always hold. */
export const serializeCookie = (args: {
  name: string;
  value: string;
  maxAgeSeconds: number;
  secure: boolean;
  /** Default `/`; a `__Host-` name is always on `/`. */
  path?: string;
}): string => {
  const demands = prefixDemands(args.name);
  return [
    `${args.name}=${args.value}`,
    `Path=${demands.rootPath ? '/' : (args.path ?? '/')}`,
    `Max-Age=${Math.max(0, Math.round(args.maxAgeSeconds))}`,
    'HttpOnly',
    'SameSite=Lax',
    ...(args.secure || demands.secure ? ['Secure'] : []),
  ].join('; ');
};
