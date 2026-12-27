'use client';

import { useCredits } from '../credits.js';
import { useBuyCredits } from './buyCredits.js';
import type { CreditsMessages } from './messages.js';
import { useCreditsText } from './strings.js';

export type CreditsProps = {
  messages?: Partial<CreditsMessages>;
  /**
   * Where the person buys credits; default the provider's `buyCreditsUrl`, or
   * the Credits page when the project sells packages.
   */
  buyUrl?: string;
  className?: string;
};

/**
 * The active actor's balance in the handler's credits ledger and a link to buy
 * more; nothing when the handler serves no credits.
 */
export const Credits = (props: CreditsProps) => {
  const credits = useCredits();
  const buy = useBuyCredits({ url: props.buyUrl, wanted: credits.enabled });
  const text = useCreditsText(props.messages);
  if (!credits.enabled) return null;
  const className = ['experts-credits', props.className].filter(Boolean).join(' ');
  return (
    <div className={className}>
      <span className="experts-credits__balance" aria-live="polite">
        {credits.credits ? text.balance(credits.credits.balance) : text.none}
      </span>
      {buy ? (
        <a className="experts-link experts-credits__buy" {...buy}>
          {text.buy}
        </a>
      ) : null}
    </div>
  );
};
