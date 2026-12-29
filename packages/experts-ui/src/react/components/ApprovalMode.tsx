'use client';

import { useId } from 'react';
import { useApprovalMode } from '../hooks.js';
import type { ApprovalsMessages } from './messages.js';
import { PageSection } from './PageLayout.js';
import { errorText, useApprovalsText } from './strings.js';

export type ApprovalModeProps = {
  messages?: Partial<ApprovalsMessages>;
  className?: string;
};

/**
 * Where the person chooses how the assistant asks before it changes
 * something; nothing when the app allows a single mode.
 */
export const ApprovalMode = (props: ApprovalModeProps) => {
  const { status, enabled, mode, modes, select, pending, actionError } = useApprovalMode();
  const text = useApprovalsText(props.messages);
  const name = useId();
  if (status === 'unavailable') {
    return (
      <PageSection title={text.modeTitle} className={props.className}>
        <p className="experts-data__error" role="alert">
          {text.modeUnavailable}
        </p>
      </PageSection>
    );
  }
  if (!enabled || !mode) return null;
  // Read only is in force without being on offer when no other mode is strict enough.
  if (modes.length < 2 && modes.includes(mode)) return null;
  return (
    <PageSection title={text.modeTitle} className={props.className}>
      {modes.includes(mode) ? null : <p className="experts-data__notice">{text.chooseAgain}</p>}
      <fieldset className="experts-approval-mode" aria-label={text.modeTitle}>
        {modes.map((item) => (
          <label key={item} className="experts-approval-mode__option">
            <input
              type="radio"
              name={name}
              value={item}
              checked={(pending ?? mode) === item}
              disabled={pending !== null}
              onChange={() => void select(item)}
            />
            <span>
              <span className="experts-approval-mode__name">{text.modes[item].name}</span>
              <span className="experts-approval-mode__about">{text.modes[item].about}</span>
            </span>
          </label>
        ))}
      </fieldset>
      {actionError ? (
        <p className="experts-data__error" role="alert">
          {errorText(text.errors, actionError.code)}
        </p>
      ) : null}
    </PageSection>
  );
};
