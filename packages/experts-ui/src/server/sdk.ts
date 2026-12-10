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

export type SdkResult = { data?: unknown; error?: unknown; response?: Response };

export const call = async <T>(args: {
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

