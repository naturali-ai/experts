'use client';

import { useEffect, useId, useState, type ReactNode } from 'react';
import { CopyIcon } from './icons.js';
import { useShellText } from './strings.js';

export type CopyFieldProps = {
  label: ReactNode;
  value: string;
  /** What to know before using the value, under it. */
  hint?: ReactNode;
  /** Shows the whole value, over as many lines as it takes: a command to run. */
  multiline?: boolean;
  /** The button's text, and what it says once the value is copied. */
  copy?: string;
  copied?: string;
};

/** A labelled value to select or copy. */
export const CopyField = (props: CopyFieldProps) => {
  const { label, value, hint, multiline } = props;
  const text = useShellText();
  const [copied, setCopied] = useState(false);
  const id = useId();
  const describedBy = hint ? `${id}-hint` : undefined;

  useEffect(() => {
    if (!copied) return;
    const timer = setTimeout(() => setCopied(false), 2000);
    return () => clearTimeout(timer);
  }, [copied]);

  return (
    <>
      {multiline ? (
        <span id={`${id}-label`} className="experts-label">
          {label}
        </span>
      ) : (
        <label className="experts-label" htmlFor={id}>
          {label}
        </label>
      )}
      <div className={multiline ? 'experts-copy' : 'experts-mcp__address'}>
        {multiline ? (
          <pre
            className="experts-copy__value"
            role="group"
            aria-labelledby={`${id}-label`}
            aria-describedby={describedBy}
          >
            <code>{value}</code>
          </pre>
        ) : (
          <input
            id={id}
            className="experts-mcp__url"
            readOnly
            value={value}
            aria-describedby={describedBy}
            onFocus={(event) => event.currentTarget.select()}
          />
        )}
        <button
          type="button"
          className="experts-button experts-mcp__copy"
          onClick={() => {
            void navigator.clipboard?.writeText(value).then(() => setCopied(true));
          }}
        >
          <CopyIcon />
          <span aria-live="polite">
            {copied ? (props.copied ?? text.copied) : (props.copy ?? text.copy)}
          </span>
        </button>
      </div>
      {hint ? (
        <p id={describedBy} className="experts-field__hint">
          {hint}
        </p>
      ) : null}
    </>
  );
};
