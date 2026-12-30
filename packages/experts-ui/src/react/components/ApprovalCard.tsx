'use client';

import { useId, useState, type FormEvent } from 'react';
import { UNPAYABLE_CODE } from '../../shared/credits.js';
import type { ApprovalAnswers, ApprovalView } from '../hooks.js';
import { useBuyCredits } from './buyCredits.js';
import type { ApprovalsMessages } from './messages.js';
import { errorText, useApprovalsText } from './strings.js';

export type ApprovalCardProps = {
  approval: ApprovalView;
  /** Answers it: what `useApprovals()` or `useApproval()` returned. */
  answers: ApprovalAnswers;
  /** Called once the person answered it here. */
  onAnswered?: (decision: 'approve' | 'reject') => void;
  messages?: Partial<ApprovalsMessages>;
  className?: string;
};

const REASON_MAX = 2000;

const shown = (value: unknown): string =>
  typeof value === 'string' ? value : (JSON.stringify(value, null, 2) ?? '');

/**
 * One action the assistant wants to run: what it does, with "Approve" and
 * "Reject" while it waits, and how it ended after.
 */
export const ApprovalCard = (props: ApprovalCardProps) => {
  const { approval, answers } = props;
  const text = useApprovalsText(props.messages);
  const id = useId();
  const [rejecting, setRejecting] = useState(false);
  const [reason, setReason] = useState('');
  const pending = approval.status === 'pending';
  const busy = answers.answering !== null;
  const failed =
    answers.actionError?.approvalId === approval.id ? answers.actionError.error : null;
  const entries = Object.entries(approval.arguments);
  const buy = useBuyCredits({ wanted: pending && failed?.code === UNPAYABLE_CODE });

  const approve = async () => {
    if (await answers.approve(approval.id)) props.onAnswered?.('approve');
  };
  const reject = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (await answers.reject(approval.id, reason.trim())) props.onAnswered?.('reject');
  };

  const className = ['experts-approval', props.className].filter(Boolean).join(' ');
  return (
    <section className={className} data-status={approval.status} aria-labelledby={`${id}-title`}>
      <p className="experts-label" id={`${id}-title`}>
        {text.cardTitle}
      </p>
      {approval.description ? (
        <p className="experts-approval__description">{approval.description}</p>
      ) : (
        <>
          <p className="experts-approval__description">{approval.action ?? text.unnamedAction}</p>
          {entries.length ? (
            <dl className="experts-approval__arguments">
              {entries.map(([name, value]) => (
                <div key={name}>
                  <dt>{name}</dt>
                  <dd>{shown(value)}</dd>
                </div>
              ))}
            </dl>
          ) : null}
        </>
      )}
      {!pending ? (
        <p className="experts-approval__status" role="status">
          {text.statuses[approval.status]}
        </p>
      ) : rejecting ? (
        <form className="experts-approval__rejection" onSubmit={(event) => void reject(event)}>
          <label className="experts-label" htmlFor={`${id}-reason`}>
            {text.reasonLabel}
          </label>
          <textarea
            id={`${id}-reason`}
            className="experts-input"
            rows={2}
            maxLength={REASON_MAX}
            value={reason}
            autoFocus
            onChange={(event) => setReason(event.target.value)}
          />
          <div className="experts-data__actions">
            <button type="submit" className="experts-button" disabled={busy}>
              {text.reject}
            </button>
            <button
              type="button"
              className="experts-link"
              disabled={busy}
              onClick={() => setRejecting(false)}
            >
              {text.cancel}
            </button>
          </div>
        </form>
      ) : (
        <>
          <div className="experts-data__actions">
            {approval.can_approve ? (
              <button
                type="button"
                className="experts-button"
                disabled={busy}
                onClick={() => void approve()}
              >
                {answers.answering === approval.id ? text.answering : text.approve}
              </button>
            ) : null}
            <button
              type="button"
              className="experts-link"
              disabled={busy}
              onClick={() => setRejecting(true)}
            >
              {text.reject}
            </button>
          </div>
          <p className="experts-approval__hint">
            {approval.can_approve
              ? approval.expires_at
                ? text.expiresAt(approval.expires_at)
                : null
              : text.readOnly}
          </p>
        </>
      )}
      {failed && pending ? (
        <p className="experts-data__error" role="alert">
          {errorText(text.errors, failed.code)}
          {buy ? (
            <>
              {' '}
              <a className="experts-link" {...buy}>
                {text.buyCredits}
              </a>
            </>
          ) : null}
        </p>
      ) : null}
    </section>
  );
};
