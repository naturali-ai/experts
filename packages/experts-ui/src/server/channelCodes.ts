import type { ClientFor } from './client.js';
import { isRecord } from './definitions.js';
import { call } from './sdk.js';

/** A code that links the chat it is sent from to the actor that asked for it. */
export type ChannelCode = {
  code: string;
  /** Opens the person's chat with the channel, the code written; `null` for a channel with no such link. */
  url: string | null;
  /** When the code stops working, in milliseconds. */
  expiresAt: number;
};

// Called by path: the SDK has no typed method yet. Once it has, swap it in here.
const CHANNEL_CODE_URL = '/v1/projects/{project_id}/actor-auth/link/channel-code';

const readCode = (data: unknown): ChannelCode | null => {
  if (!isRecord(data) || typeof data.code !== 'string' || !data.code) return null;
  const expiresAt = new Date(String(data.expires_at)).getTime();
  if (Number.isNaN(expiresAt)) return null;
  return { code: data.code, url: typeof data.url === 'string' ? data.url : null, expiresAt };
};

/** Asks for channel link codes as the person: their access token says whose account it is. */
export const createChannelCodes =
  (args: { projectId: string; clientFor: ClientFor }) =>
  (request: {
    accessToken: string;
    channelId: string;
    language: string | null;
    /** Whether the chat's cases move to the person's account; `null` leaves it to naturali. */
    bringCases: boolean | null;
  }) =>
    call({
      run: () =>
        args.clientFor(request.accessToken).http.post({
          url: CHANNEL_CODE_URL,
          path: { project_id: args.projectId },
          body: {
            channel_id: request.channelId,
            ...(request.language ? { language: request.language } : {}),
            ...(request.bringCases === null ? {} : { bring_cases: request.bringCases }),
          },
          headers: { 'Content-Type': 'application/json' },
        }),
      read: readCode,
    });

export type RequestChannelCode = ReturnType<typeof createChannelCodes>;
