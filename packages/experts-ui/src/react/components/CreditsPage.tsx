'use client';

import type { ComponentType } from 'react';
import { useCredits } from '../hooks.js';
import { CreditPackages } from './CreditPackages.js';
import type { CreditsMessages } from './messages.js';
import { PageLayout, PageSection } from './PageLayout.js';
import { useCreditsText } from './strings.js';

/** The Credits page's slots; `null` leaves one out. */
export type CreditsPageComponents = {
  /** What is on sale, each package with its buy button. */
  CreditPackages: ComponentType | null;
};

export type CreditsPageProps = {
  components?: Partial<CreditsPageComponents>;
  messages?: Partial<CreditsMessages>;
  className?: string;
};

/**
 * The active actor's balance and the packages of credits on sale
 * (`paths.credits`), where a checkout returns the person.
 */
export const CreditsPage = (props: CreditsPageProps) => {
  const { status, enabled, credits } = useCredits();
  const text = useCreditsText(props.messages);
  const Packages =
    props.components?.CreditPackages === undefined ? CreditPackages : props.components.CreditPackages;
  const className = ['experts-credits-page', props.className].filter(Boolean).join(' ');
  if (status === 'ready' && !enabled) {
    return (
      <PageLayout title={text.title} className={className}>
        <p className="experts-data__notice">{text.off}</p>
      </PageLayout>
    );
  }
  return (
    <PageLayout title={text.title} description={text.intro} className={className}>
      <PageSection title={text.balanceTitle}>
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
    </PageLayout>
  );
};
