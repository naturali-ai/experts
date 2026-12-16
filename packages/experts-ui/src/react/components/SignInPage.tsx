'use client';

import type { ReactNode } from 'react';
import { Brand } from './Brand.js';
import type { ShellMessages } from './messages.js';
import { SignIn } from './SignIn.js';

export type SignInPageProps = {
  messages?: Partial<ShellMessages>;
  /** Shown above the card in place of the brand's name. */
  brand?: ReactNode;
  className?: string;
};

/**
 * The brand above one centered `<SignIn/>` card. For another layout, render
 * `<SignIn/>` in your own page.
 */
export const SignInPage = (props: SignInPageProps) => {
  const brand = props.brand ?? <Brand messages={props.messages} />;
  const className = ['experts-sign-in-page', props.className].filter(Boolean).join(' ');
  return (
    <div className={className}>
      <div className="experts-sign-in-page__content">
        <div className="experts-sign-in-page__brand">{brand}</div>
        <SignIn />
      </div>
    </div>
  );
};
