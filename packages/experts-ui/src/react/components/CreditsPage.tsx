'use client';

import type { ComponentType } from 'react';
import { useCheckoutReturn, useCredits, useExperts } from '../hooks.js';
import { CreditHistory } from './CreditHistory.js';
import { CreditPackages } from './CreditPackages.js';
import type { CreditsMessages } from './messages.js';
import { PageLayout, PageSection } from './PageLayout.js';
import { fillSlots } from './slots.js';
import { useCreditsText } from './strings.js';

/** The Credits page's slots; `null` leaves one out. */
export type CreditsPageComponents = {
  /** What is on sale, each package with its buy button. */
  CreditPackages: ComponentType | null;
  /** The purchases, refunds, welcome credits and usage. */
  CreditHistory: ComponentType | null;
};

export type CreditsPageProps = {
  components?: Partial<CreditsPageComponents>;
  messages?: Partial<CreditsMessages>;
  className?: string;
};

const DEFAULT_PARTS: CreditsPageComponents = { CreditPackages, CreditHistory };

const CheckoutReturn = (props: { text: CreditsMessages }) => {
  const { text } = props;
  const { status, credits, checkAgain } = useCheckoutReturn();
  if (status === 'none') return null;
  return (
    <div className="experts-checkout-return">
      <p role="status">
        {status === 'paid' && credits !== null
          ? text.paid(credits)
          : status === 'late'
            ? text.late
            : status === 'pending'
              ? text.pending
              : text.confirming}
      </p>
      {status === 'late' ? (
        <button type="button" className="experts-link" onClick={checkAgain}>
          {text.checkAgain}
        </button>
      ) : null}
    </div>
  );
};

/**
 * The active actor's balance, the packages of credits on sale and the history
 * (`paths.credits`), where a checkout returns the person and shows how it went.
 */
export const CreditsPage = (props: CreditsPageProps) => {
  const { auth } = useExperts();
  const group = auth.actor?.group;
  const { status, enabled, credits } = useCredits();
  const text = useCreditsText(props.messages);
  const { CreditPackages: Packages = CreditPackages, CreditHistory: History = CreditHistory } =
    fillSlots(DEFAULT_PARTS, props.components);
  const className = ['experts-credits-page', props.className].filter(Boolean).join(' ');
  if (status === 'ready' && !enabled) {
    return (
      <PageLayout title={text.title} className={className}>
        <p className="experts-data__notice">{text.off}</p>
      </PageLayout>
    );
  }
  return (
    <PageLayout
      title={text.title}
      description={group ? text.groupIntro : text.intro}
      className={className}
    >
      <CheckoutReturn text={text} />
      <PageSection title={group ? text.groupBalanceTitle(group.name) : text.balanceTitle}>
        {status === 'loading' ? (
          <p className="experts-data__notice">{text.loading}</p>
        ) : enabled ? (
          <p className="experts-credits-page__balance" aria-live="polite">
            {credits ? text.balance(credits.balance) : text.none}
          </p>
        ) : (
          <p className="experts-data__notice" role="alert">
            {text.unavailable}
          </p>
        )}
      </PageSection>
      {Packages ? <Packages /> : null}
      {History ? <History /> : null}
    </PageLayout>
  );
};
