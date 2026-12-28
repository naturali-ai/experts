'use client';

import { useCreditHistory } from '../hooks.js';
import type { CreditsMessages } from './messages.js';
import { PageSection } from './PageLayout.js';
import { useCreditsText } from './strings.js';

export type CreditHistoryProps = {
  messages?: Partial<CreditsMessages>;
  className?: string;
};

/**
 * What came into and out of the active actor's credits: purchases, refunds,
 * welcome credits and each day's usage; nothing when the handler serves no
 * credits.
 */
export const CreditHistory = (props: CreditHistoryProps) => {
  const { status, enabled, rows, hasMore, loadMore, pending, error } = useCreditHistory();
  const text = useCreditsText(props.messages);
  if (status === 'ready' && !enabled) return null;
  // A group's history is its admins'.
  if (error?.code === 'GROUP_ADMIN_REQUIRED') return null;
  const className = ['experts-credit-history', props.className].filter(Boolean).join(' ');
  return (
    <PageSection title={text.historyTitle} className={className}>
      {status === 'loading' ? <p className="experts-data__notice">{text.loading}</p> : null}
      {status === 'ready' && !rows.length ? (
        <p className="experts-data__notice">{text.noHistory}</p>
      ) : null}
      {rows.length ? (
        <ul className="experts-credit-history__list">
          {rows.map((row) => (
            <li key={row.id} className="experts-credit-history__row">
              <span className="experts-credit-history__what">
                {row.partial ? text.partialUsage : text.historyKind(row.kind, row.package_name)}
              </span>
              <span className="experts-credit-history__date">
                {row.created_at ? text.formatDate(row.created_at) : ''}
              </span>
              <span className="experts-credit-history__amount">{text.signedAmount(row.amount)}</span>
            </li>
          ))}
        </ul>
      ) : null}
      {error ? (
        <p className="experts-data__notice" role="alert">
          {text.historyUnavailable}
        </p>
      ) : null}
      {hasMore ? (
        <button
          type="button"
          className="experts-link experts-credit-history__more"
          disabled={pending}
          onClick={() => void loadMore()}
        >
          {pending ? text.loading : text.showMore}
        </button>
      ) : null}
    </PageSection>
  );
};
