import { isRecord } from './definitions.js';
import { errorResponse } from './errors.js';
import { readText } from './readText.js';

export const JSON_BODY_MAX_BYTES = 256 * 1024;

/** The JSON object a request carries, or the refusal: every route's body is read here. */
export const readJson = async (request: Request): Promise<Record<string, unknown> | Response> => {
  const text = await readText(request.body, JSON_BODY_MAX_BYTES);
  if (text === null) {
    return errorResponse({
      status: 413,
      code: 'PAYLOAD_TOO_LARGE',
      message: `The body must be at most ${JSON_BODY_MAX_BYTES} bytes.`,
    });
  }
  let body: unknown;
  try {
    body = JSON.parse(text);
  } catch {
    // Answered below.
  }
  if (isRecord(body)) return body;
  return errorResponse({
    status: 400,
    code: 'VALIDATION_FAILED',
    message: 'The body must be a JSON object.',
  });
};
