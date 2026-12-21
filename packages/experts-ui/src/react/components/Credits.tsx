'use client';

import { useOptionalExperts } from '../hooks.js';
import { useCredits } from '../credits.js';
import type { CreditsMessages } from './messages.js';
import { useCreditsText } from './strings.js';

export type CreditsProps = {
  messages?: Partial<CreditsMessages>;
  /** Where the person buys credits; default the provider's `buyCreditsUrl`. */
  buyUrl?: string;
  className?: string;
};

/**
 * The active actor's balance in the handler's credits ledger and a link to buy
 * more; nothing when the handler serves no credits.
 */
export const Credits = (props: CreditsProps) => {
  const experts = useOptionalExperts();
  const credits = useCredits();
  const text = useCreditsText(props.messages);
  if (!credits.enabled) return null;
  const buyUrl = props.buyUrl ?? experts?.buyCreditsUrl ?? null;
  const className = ['experts-credits', props.className].filter(Boolean).join(' ');
  return (
    <div className={className}>
      <span className="experts-credits__balance" aria-live="polite">
        {credits.credits ? text.balance(credits.credits.balance) : text.none}
      </span>
      {buyUrl ? (
        <a className="experts-link experts-credits__buy" href={buyUrl}>
          {text.buy}
        </a>
      ) : null}
    </div>
  );
};
