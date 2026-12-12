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

export const serializeCookie = (args: {
  name: string;
  value: string;
  maxAgeSeconds: number;
  secure: boolean;
  /** Default `/`. */
  path?: string;
}): string =>
  [
    `${args.name}=${args.value}`,
    `Path=${args.path ?? '/'}`,
    `Max-Age=${Math.max(0, Math.round(args.maxAgeSeconds))}`,
    'HttpOnly',
    'SameSite=Lax',
    ...(args.secure ? ['Secure'] : []),
  ].join('; ');
