/** Opens a conversation. The handler takes one without its key too, from an older page. */
export type OpenSessionBody = {
  name?: string;
  /** One per conversation opened: a repeat answers the session it opened. */
  idempotency_key: string;
};

/** Sends a message. The handler takes one without its keys too, from an older page. */
export type SendMessageBody = {
  message: string;
  /** One per message: a repeat stores no other. */
  idempotency_key: string;
  /** One per turn answering it: a repeat answers that turn, failed or not. */
  turn_idempotency_key: string;
  /** The pending request the chat invites a "yes" to, which the message may approve. */
  approval_id?: string;
};
