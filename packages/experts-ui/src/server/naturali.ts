import { NaturaliClient } from '@naturali/sdk';

export type Tokens = {
  actorId: string;
  accessToken: string;
  refreshToken: string;
  expiresIn: number;
  refreshExpiresAt: number | null;
};

export type Refusal = {
  status: number;
  code: string;
  message: string;
  /** naturali's `meta.field`: the request field the refusal names. */
  field?: string;
};

export type Outcome<T> = { ok: true; value: T } | { ok: false; refusal: Refusal };

const UNREACHABLE: Refusal = {
  status: 502,
  code: 'UPSTREAM_UNAVAILABLE',
  message: 'naturali could not be reached.',
};

const readRefusal = (args: { status: number; error: unknown }): Refusal => {
  const envelope = args.error;
  if (
    typeof envelope === 'object' &&
    envelope !== null &&
    'error' in envelope &&
    typeof envelope.error === 'object' &&
    envelope.error !== null &&
    'code' in envelope.error &&
    typeof envelope.error.code === 'string'
  ) {
    const message =
      'message' in envelope.error && typeof envelope.error.message === 'string'
        ? envelope.error.message
        : envelope.error.code;
    const meta = 'meta' in envelope.error ? envelope.error.meta : undefined;
    const field =
      typeof meta === 'object' && meta !== null && 'field' in meta && typeof meta.field === 'string'
        ? meta.field
        : undefined;
    return { status: args.status, code: envelope.error.code, message, ...(field ? { field } : {}) };
  }
  return { status: args.status, code: 'UPSTREAM_ERROR', message: 'naturali refused the request.' };
};

const readTokens = (args: {
  data: unknown;
  actorId?: string;
}): Tokens | null => {
  const data = args.data;
  if (typeof data !== 'object' || data === null) return null;
  const actorId = 'actor_id' in data ? data.actor_id : args.actorId;
  const accessToken = 'access_token' in data ? data.access_token : undefined;
  const refreshToken = 'refresh_token' in data ? data.refresh_token : undefined;
  const expiresIn = 'expires_in' in data ? data.expires_in : undefined;
  const expiresAt = 'expires_at' in data ? data.expires_at : undefined;
  if (
    typeof actorId !== 'string' ||
    typeof accessToken !== 'string' ||
    typeof refreshToken !== 'string' ||
    typeof expiresIn !== 'number'
  ) {
    return null;
  }
  const refreshExpiresAt =
    typeof expiresAt === 'string' && !Number.isNaN(Date.parse(expiresAt))
      ? Date.parse(expiresAt)
      : null;
  return { actorId, accessToken, refreshToken, expiresIn, refreshExpiresAt };
};

type SdkResult = { data?: unknown; error?: unknown; response?: Response };

const call = async <T>(args: {
  run: () => Promise<SdkResult>;
  read: (data: unknown) => T | null;
}): Promise<Outcome<T>> => {
  let result: SdkResult;
  try {
    result = await args.run();
  } catch {
    return { ok: false, refusal: UNREACHABLE };
  }
  const status = result.response?.status ?? 502;
  if (result.error !== undefined || status >= 400) {
    return { ok: false, refusal: readRefusal({ status, error: result.error }) };
  }
  const value = args.read(result.data);
  if (value === null) {
    return {
      ok: false,
      refusal: { status: 502, code: 'UPSTREAM_ERROR', message: 'naturali answered an unexpected body.' },
    };
  }
  return { ok: true, value };
};

// Every call here carries the project API key; nothing else in the package
// holds it.
export const createNaturali = (args: { apiKey: string; projectId: string }) => {
  const client = new NaturaliClient({ token: args.apiKey });
  const path = { project_id: args.projectId };
  return {
    sendCode: (body: { email: string }) =>
      call({
        run: () => client.actorAuth.sendActorSignInCode({ path, body }),
        read: () => true as const,
      }),
    verifyCode: (body: { email: string; code: string; audience: string; policyIds: string[] }) =>
      call({
        run: () =>
          client.actorAuth.verifyActorSignInCode({
            path,
            body: {
              email: body.email,
              code: body.code,
              audience: body.audience,
              policy_ids: body.policyIds,
            },
          }),
        read: (data) => readTokens({ data }),
      }),
    refresh: (body: { refreshToken: string; actorId: string }) =>
      call({
        run: () =>
          client.actorTokens.refreshActorToken({
            path,
            body: { refresh_token: body.refreshToken },
          }),
        read: (data) => readTokens({ data, actorId: body.actorId }),
      }),
  };
};

export type Naturali = ReturnType<typeof createNaturali>;
