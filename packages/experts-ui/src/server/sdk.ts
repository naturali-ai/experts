import { isRecord } from './definitions.js';

export type Refusal = {
  status: number;
  code: string;
  message: string;
  /** naturali's `meta.field`: the request field the refusal names. */
  field?: string;
  /** naturali's `meta.playbook_id`: the playbook the refusal names. */
  playbookId?: string;
  /** naturali's `Retry-After`, relayed with the refusal. */
  retryAfter?: string;
  /** naturali's `meta.subscription_ids`: the subscriptions that will renew. */
  subscriptionIds?: string[];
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
    const metaText = (key: string) => {
      const value = isRecord(meta) ? meta[key] : undefined;
      return typeof value === 'string' && value ? value : undefined;
    };
    const field = metaText('field');
    const playbookId = metaText('playbook_id');
    const ids = isRecord(meta) ? meta.subscription_ids : undefined;
    const subscriptionIds = Array.isArray(ids)
      ? ids.filter((id): id is string => typeof id === 'string' && id !== '')
      : [];
    return {
      status: args.status,
      code: envelope.error.code,
      message,
      ...(field ? { field } : {}),
      ...(playbookId ? { playbookId } : {}),
      ...(subscriptionIds.length > 0 ? { subscriptionIds } : {}),
    };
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
    const refusal = readRefusal({ status, error: result.error });
    const retryAfter = result.response?.headers.get('Retry-After');
    return { ok: false, refusal: retryAfter ? { ...refusal, retryAfter } : refusal };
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

