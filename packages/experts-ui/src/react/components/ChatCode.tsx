'use client';

import { useId, useMemo } from 'react';
import { encode } from 'uqr';
import type { AccountCode, AccountProviderView } from '../hooks.js';
import { CopyField } from './CopyField.js';
import type { LinkedAccountsMessages } from './messages.js';

// Dark on light whatever the theme: a camera reads no other.
const QrCode = (props: { value: string; label: string }) => {
  const { data, size } = useMemo(() => encode(props.value, { border: 2 }), [props.value]);
  const path = data
    .flatMap((row, y) => row.map((dark, x) => (dark ? `M${x} ${y}h1v1h-1z` : '')))
    .join('');
  return (
    <svg
      className="experts-accounts__qr"
      role="img"
      aria-label={props.label}
      viewBox={`0 0 ${size} ${size}`}
      shapeRendering="crispEdges"
    >
      <rect width={size} height={size} fill="#fff" />
      <path d={path} fill="#000" />
    </svg>
  );
};

/** What becomes of the chat's cases, chosen before the code is asked for. */
export const ChatChoice = (props: {
  text: LinkedAccountsMessages;
  bringCases: boolean;
  requesting: boolean;
  onBringCases: (bringCases: boolean) => void;
  onContinue: () => void;
  onCancel: () => void;
}) => {
  const { text } = props;
  const helpId = useId();
  return (
    <div className="experts-accounts__code">
      <div>
        <label className="experts-accounts__choice">
          <input
            type="checkbox"
            checked={props.bringCases}
            disabled={props.requesting}
            aria-describedby={helpId}
            onChange={(event) => props.onBringCases(event.target.checked)}
          />
          <span>{text.bringCases}</span>
        </label>
        <p id={helpId} className="experts-data__intro">
          {text.bringCasesHelp}
        </p>
      </div>
      <div className="experts-accounts__actions">
        <button
          type="button"
          className="experts-button"
          disabled={props.requesting}
          onClick={props.onContinue}
        >
          {props.requesting ? text.gettingCode : text.goOn}
        </button>
        <button
          type="button"
          className="experts-link"
          disabled={props.requesting}
          onClick={props.onCancel}
        >
          {text.cancel}
        </button>
      </div>
    </div>
  );
};

/** How to link a chat of any channel: the code, where it goes and what it does. */
export const ChatCode = (props: {
  provider: AccountProviderView;
  code: AccountCode;
  text: LinkedAccountsMessages;
  requesting: boolean;
  onNewCode: () => void;
  onCancel: () => void;
}) => {
  const { code, provider, text } = props;
  const { contact, name } = provider;
  const cancel = (
    <button type="button" className="experts-link" onClick={props.onCancel}>
      {text.cancel}
    </button>
  );
  if (code.expired) {
    return (
      <div className="experts-accounts__code">
        <p className="experts-data__intro" role="status">
          {text.codeExpired}
        </p>
        <div className="experts-accounts__actions">
          <button
            type="button"
            className="experts-button"
            disabled={props.requesting}
            onClick={props.onNewCode}
          >
            {props.requesting ? text.gettingCode : text.newCode}
          </button>
          {cancel}
        </div>
      </div>
    );
  }
  return (
    <div className="experts-accounts__code">
      {code.url ? (
        <>
          <p>{text.openChatSteps(name)}</p>
          <div>
            <a
              className="experts-button experts-accounts__open"
              href={code.url}
              target="_blank"
              rel="noopener noreferrer"
            >
              {text.openChat(name)}
            </a>
          </div>
          <div className="experts-accounts__scan">
            <QrCode value={code.url} label={text.qrCode(name)} />
            <p className="experts-data__intro">{text.scan}</p>
          </div>
        </>
      ) : (
        <>
          <p>{contact ? text.sendCodeTo(contact, name) : text.sendCode(name)}</p>
          <div className="experts-accounts__field">
            <CopyField
              label={text.codeLabel}
              value={code.code}
              copy={text.copy}
              copied={text.copied}
            />
          </div>
        </>
      )}
      <p className="experts-data__intro">{text.codeErases}</p>
      <p className="experts-data__intro">{text.codePrivate}</p>
      <div className="experts-accounts__actions">
        <p className="experts-data__intro" role="status">
          {text.waiting}
        </p>
        {cancel}
      </div>
    </div>
  );
};
