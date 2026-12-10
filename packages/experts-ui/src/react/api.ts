export type ExpertsError = { status: number; code: string; message: string };

export type ApiResult<T> = { ok: true; data: T } | { ok: false; error: ExpertsError };

const readError = async (response: Response): Promise<ExpertsError> => {
  try {
    const body: unknown = await response.json();
    if (
      typeof body === 'object' &&
      body !== null &&
      'error' in body &&
      typeof body.error === 'object' &&
      body.error !== null &&
      'code' in body.error &&
      typeof body.error.code === 'string'
    ) {
      const message =
        'message' in body.error && typeof body.error.message === 'string'
          ? body.error.message
          : body.error.code;
      return { status: response.status, code: body.error.code, message };
    }
  } catch {
    // Falls through to the generic error below.
  }
  return { status: response.status, code: 'UNKNOWN_ERROR', message: response.statusText };
};

export const callExperts = async <T>(args: {
  basePath: string;
  path: string;
  method: 'GET' | 'POST';
  body?: unknown;
}): Promise<ApiResult<T>> => {
  let response: Response;
  try {
    response = await fetch(`${args.basePath}/${args.path}`, {
      method: args.method,
      credentials: 'same-origin',
      headers: args.method === 'POST' ? { 'Content-Type': 'application/json' } : undefined,
      body: args.method === 'POST' ? JSON.stringify(args.body ?? {}) : undefined,
    });
  } catch {
    return {
      ok: false,
      error: { status: 0, code: 'NETWORK_ERROR', message: 'The server could not be reached.' },
    };
  }
  if (!response.ok) return { ok: false, error: await readError(response) };
  if (response.status === 204) return { ok: true, data: undefined as T };
  return { ok: true, data: (await response.json()) as T };
};
