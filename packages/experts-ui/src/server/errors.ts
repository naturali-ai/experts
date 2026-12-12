export type ErrorBody = { error: { code: string; message: string; playbook_id?: string } };

export const json = (args: {
  status: number;
  body?: unknown;
  headers?: HeadersInit;
}): Response => {
  const headers = new Headers(args.headers);
  headers.set('Cache-Control', 'no-store');
  if (args.body === undefined) {
    return new Response(null, { status: args.status, headers });
  }
  headers.set('Content-Type', 'application/json');
  return new Response(JSON.stringify(args.body), {
    status: args.status,
    headers,
  });
};

export const errorResponse = (args: {
  status: number;
  code: string;
  message: string;
  /** The playbook a refusal names, such as the one whose case comes first. */
  playbookId?: string;
  headers?: HeadersInit;
}): Response =>
  json({
    status: args.status,
    body: {
      error: {
        code: args.code,
        message: args.message,
        ...(args.playbookId ? { playbook_id: args.playbookId } : {}),
      },
    } satisfies ErrorBody,
    headers: args.headers,
  });
