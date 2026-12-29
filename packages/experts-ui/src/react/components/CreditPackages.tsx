'use client';

import { useCreditCheckout, useCreditPackages, useExperts } from '../hooks.js';
import type { CreditsMessages } from './messages.js';
import { PageSection } from './PageLayout.js';
import { useCreditsText } from './strings.js';

export type CreditPackagesProps = {
  messages?: Partial<CreditsMessages>;
  className?: string;
};

/**
 * The packages of credits on sale, each with a button that sends the person to
 * its payment page; nothing when the handler serves no credits, or in a group
 * whose credits the person may not buy.
 */
export const CreditPackages = (props: CreditPackagesProps) => {
  const { auth } = useExperts();
  const { status, enabled, packages, mayBuy, refresh } = useCreditPackages();
  const checkout = useCreditCheckout();
  const text = useCreditsText(props.messages);
  const group = auth.actor?.group;
  if (status === 'ready' && (!enabled || !mayBuy)) return null;
  // Whether the section is theirs is not known yet.
  if (status === 'loading' && group) return null;

  const buy = async (id: string) => {
    // The error is read from the hook; a list that changed is read again.
    if (!(await checkout.open(id))) refresh();
  };

  const className = ['experts-credit-packages', props.className].filter(Boolean).join(' ');
  return (
    <PageSection title={group ? text.groupPackagesTitle(group.name) : text.packagesTitle} className={className}>
      {checkout.error ? (
        <p className="experts-data__error" role="alert">
          {text.checkoutFailed} {text.errors[checkout.error.code] ?? checkout.error.message}
        </p>
      ) : null}
      {status === 'loading' ? <p className="experts-data__notice">{text.loading}</p> : null}
      {status === 'unavailable' && !packages.length ? (
        <p className="experts-data__notice" role="alert">
          {text.packagesUnavailable}
        </p>
      ) : null}
      {status === 'ready' && !packages.length ? (
        <p className="experts-data__notice">{text.noPackages}</p>
      ) : null}
      {packages.length ? (
        <ul className="experts-credit-packages__list">
          {packages.map((item) => {
            const price = text.price(item.price, item.currency);
            return (
              <li key={item.id} className="experts-credit-packages__package">
                <div>
                  <p className="experts-credit-packages__name">{item.name}</p>
                  <p className="experts-data__intro">{text.balance(item.credits)}</p>
                </div>
                <span className="experts-credit-packages__price">{price}</span>
                <button
                  type="button"
                  className="experts-button"
                  disabled={checkout.opening !== null}
                  aria-label={text.buyPackageLabel(item.name, price)}
                  onClick={() => void buy(item.id)}
                >
                  {checkout.opening === item.id ? text.opening : text.buyPackage}
                </button>
              </li>
            );
          })}
        </ul>
      ) : null}
    </PageSection>
  );
};
