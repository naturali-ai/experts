'use client';

import type { ReactNode } from 'react';
import { Brand } from './Brand.js';
import { McpConsent } from './McpConsent.js';

export type McpConsentPageProps = {
  /** Shown above the card in place of the brand's name. */
  brand?: ReactNode;
  className?: string;
};

/**
 * The brand above one centered `<McpConsent/>` card, as the sign-in page. For
 * another layout, render `<McpConsent/>` in your own page.
 */
export const McpConsentPage = (props: McpConsentPageProps) => {
  const brand = props.brand ?? <Brand />;
  const className = ['experts-sign-in-page', props.className].filter(Boolean).join(' ');
  return (
    <div className={className}>
      <div className="experts-sign-in-page__content">
        <div className="experts-sign-in-page__brand">{brand}</div>
        <McpConsent />
      </div>
    </div>
  );
};
