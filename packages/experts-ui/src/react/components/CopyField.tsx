'use client';

import { useEffect, useId, useState } from 'react';
import { CopyIcon } from './icons.js';

/** A labelled value to select or copy. */
export const CopyField = (props: { label: string; value: string; copy: string; copied: string }) => {
  const { value } = props;
  const [copied, setCopied] = useState(false);
  const id = useId();

  useEffect(() => {
    if (!copied) return;
    const timer = setTimeout(() => setCopied(false), 2000);
    return () => clearTimeout(timer);
  }, [copied]);

  return (
    <>
      <label className="experts-label" htmlFor={id}>
        {props.label}
      </label>
      <div className="experts-mcp__address">
        <input
          id={id}
          className="experts-mcp__url"
          readOnly
          value={value}
          onFocus={(event) => event.currentTarget.select()}
        />
        <button
          type="button"
          className="experts-button experts-mcp__copy"
          onClick={() => {
            void navigator.clipboard?.writeText(value).then(() => setCopied(true));
          }}
        >
          <CopyIcon />
          <span aria-live="polite">{copied ? props.copied : props.copy}</span>
        </button>
      </div>
    </>
  );
};
