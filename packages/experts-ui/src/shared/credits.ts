/** The active actor's account in the credits ledger, as `GET credits` answers it. */
export type CreditsView = {
  /** A decimal string in the ledger's scale, such as `"12.50"`. */
  balance: string;
  /** The floor a turn's refusal is measured against; `null` is unbounded. */
  min_balance: string | null;
  /** A frozen account pays for no turn. */
  frozen: boolean;
};

/** A package of credits on sale, as `GET credit-packages` answers it. */
export type CreditPackageView = {
  id: string;
  name: string;
  /** What a purchase grants, a decimal string in the ledger's unit. */
  credits: string;
  /** A decimal string in `currency`, such as `"49.90"`. */
  price: string;
  /** An ISO 4217 code, such as `BRL`. */
  currency: string;
};

/** What the ledger says of a checkout, as `GET credits/checkouts/{id}` answers it. */
export type CheckoutView =
  /** The sale's credits are in the active actor's account. */
  | { status: 'paid'; credits: string }
  /** They are not: unpaid, or paid and not confirmed yet. */
  | { status: 'pending'; credits: null };

/** One movement of the active actor's credits, as `GET credits/transfers` answers it. */
export type CreditTransferView = {
  id: string;
  /**
   * `refund` is a refund or a dispute of a purchase, which may also give credits
   * back; `other` is any movement the app's own server wrote.
   */
  kind: 'purchase' | 'refund' | 'welcome' | 'usage' | 'other';
  /** A decimal string, negative when it left the account. */
  amount: string;
  /** Of a purchase or a refund; `null` when it is not known. */
  package_name: string | null;
  created_at: string | null;
};

/** The refusal of a turn the actor's account cannot pay. */
export const UNPAYABLE_CODE = 'ACTOR_SPEND_UNPAYABLE';

/** The refusal of a turn once the app's account reached its monthly spending cap. */
export const SPENDING_CAP_CODE = 'SPENDING_CAP_REACHED';
