import { errorResponse, json } from './errors.js';
import { isRecord } from './definitions.js';
import type { Naturali } from './naturali.js';
import type { Refusal } from './sdk.js';
import { readText } from './readText.js';

/**
 * A tool of the project the app's screens may call. Every signed-in person can
 * then call it, with any input its schema accepts.
 */
export type ExpertTool = {
  /** What the screens call it by, such as `quote`; the route segment. */
  name: string;
  /** The tool (`tool_…`); the browser never sees it. */
  toolId: string;
  /** The operation run on a tool that has several: a `builtin` or an `mcp` one. */
  action?: string;
};

type Serve = (request: Request, params: Record<string, string>) => Promise<Response>;

const TOOL_NAME = /^[a-z0-9][a-z0-9_-]{0,63}$/;
const INPUT_MAX_BYTES = 256 * 1024;

export const validateTools = (tools: ExpertTool[]): void => {
  const seen = new Set<string>();
  for (const tool of tools) {
    if (!TOOL_NAME.test(tool.name) || seen.has(tool.name)) {
      throw new Error(`createExpertsHandler: tool names must be unique and match ${TOOL_NAME}.`);
    }
    if (!tool.toolId) {
      throw new Error(`createExpertsHandler: tool \`${tool.name}\` needs \`toolId\`.`);
    }
    seen.add(tool.name);
  }
};

// One answer for a tool the app does not list and one naturali does not find.
const notFound = () =>
  errorResponse({ status: 404, code: 'RESOURCE_NOT_FOUND', message: 'Not found.' });

const invalid = (message: string) =>
  errorResponse({ status: 400, code: 'VALIDATION_FAILED', message });

// The person, or the screen that built the input, can act on these.
const RELAYED = new Set([
  'VALIDATION_FAILED',
  'ACTOR_SPEND_UNPAYABLE',
  'SPEND_UNPAYABLE',
  'PLAN_LIMIT_REACHED',
  'PROJECT_PAUSED',
  'OAUTH_CONNECTION_REQUIRED',
]);

const EXPLAINED: Record<string, string> = {
  TOOL_CALL_NOT_SUPPORTED: 'This tool runs only in a conversation, not from a screen.',
  TOOL_DISPATCH_FAILED:
    'A guardrail did not let this tool run. A call from a screen cannot wait for an approval.',
};

// naturali's message quotes the target's URL or answer, which is the app's.
const TARGET_FAILED = new Set([
  'TOOL_HTTP_ERROR',
  'MCP_TOOL_ERROR',
  'TOOL_UNREACHABLE',
  'TOOL_RESPONSE_TOO_LARGE',
  'TOOL_AUTH_FAILED',
  'OAUTH_CONNECTION_REFRESH_FAILED',
  'BUILTIN_ACTION_FAILED',
]);

const refused = (name: string, refusal: Refusal): Response => {
  const { status, code, message } = refusal;
  if (status === 404) return notFound();
  if (RELAYED.has(code) || status === 429) return errorResponse({ status, code, message });
  const explained = Object.hasOwn(EXPLAINED, code) ? EXPLAINED[code] : undefined;
  if (explained) return errorResponse({ status: 422, code, message: explained });
  console.error(`experts-ui: the tool ${name} could not be called (${status} ${code})`);
  if (TARGET_FAILED.has(code)) {
    return errorResponse({ status: 502, code, message: 'The tool failed.' });
  }
  return errorResponse({
    status: 502,
    code: 'TOOL_UNAVAILABLE',
    message: 'The tool is unavailable right now.',
  });
};

const readInput = async (request: Request): Promise<Record<string, unknown> | Response> => {
  const text = await readText(request.body, INPUT_MAX_BYTES);
  if (text === null) {
    return errorResponse({
      status: 413,
      code: 'PAYLOAD_TOO_LARGE',
      message: `The body must be at most ${INPUT_MAX_BYTES} bytes.`,
    });
  }
  let body: unknown;
  try {
    body = JSON.parse(text);
  } catch {
    // Falls through to the refusal below.
  }
  if (!isRecord(body)) return invalid('The body must be a JSON object.');
  const input = body.input === undefined ? {} : body.input;
  return isRecord(input) ? input : invalid('`input` must be a JSON object.');
};

/**
 * `POST tools/{name}/call` runs a tool the app lists, with the project key and
 * for the signed-in actor. The browser chooses the listed name and the input;
 * an `actor_id` in the input is replaced by the signed-in actor's.
 */
export const createToolRoutes = (args: {
  tools: ExpertTool[];
  naturali: Pick<Naturali, 'callTool'>;
  withActor: (
    request: Request,
    run: (actor: { actorId: string }) => Promise<Response>,
  ) => Promise<Response>;
}): Record<string, Partial<Record<string, Serve>>> => {
  const byName = new Map(args.tools.map((tool) => [tool.name, tool]));
  const run: Serve = (request, params) =>
    args.withActor(request, async ({ actorId }) => {
      const tool = byName.get(params.tool ?? '');
      if (!tool) return notFound();
      const input = await readInput(request);
      if (input instanceof Response) return input;
      const called = await args.naturali.callTool({
        toolId: tool.toolId,
        action: tool.action,
        input: Object.hasOwn(input, 'actor_id') ? { ...input, actor_id: actorId } : input,
        actorId,
        signal: request.signal,
      });
      if (!called.ok) return refused(tool.name, called.refusal);
      return json({ status: 200, body: { output: called.value.output } });
    });
  return { 'tools/:tool/call': { POST: run } };
};
