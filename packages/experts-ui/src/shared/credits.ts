/** The active actor's account in the credits ledger, as `GET credits` answers it. */
export type CreditsView = {
  /** A decimal string in the ledger's scale, such as `"12.50"`. */
  balance: string;
  /** The floor a turn's refusal is measured against; `null` is unbounded. */
  min_balance: string | null;
  /** A frozen account pays for no turn. */
  frozen: boolean;
};

/** The refusal of a turn the actor's account cannot pay. */
export const UNPAYABLE_CODE = 'ACTOR_SPEND_UNPAYABLE';
