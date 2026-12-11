'use client';

import type { ReactNode } from 'react';
import { Brand } from './Brand.js';
import type { ShellMessages } from './messages.js';
import { SignIn } from './SignIn.js';
import { useShellText } from './strings.js';

export type SignInPageProps = {
  messages?: Partial<ShellMessages>;
  /** Shown in place of the brand's name. */
  brand?: ReactNode;
  className?: string;
};

/** A full-screen sign-in: the brand's panel beside the email-and-code form. */
export const SignInPage = (props: SignInPageProps) => {
  const text = useShellText(props.messages);
  const brand = props.brand ?? <Brand messages={props.messages} />;
  const className = ['experts-sign-in-page', props.className].filter(Boolean).join(' ');
  return (
    <div className={className}>
      <section className="experts-sign-in-page__aside">
        <div className="experts-sign-in-page__brand">{brand}</div>
        <div>
          <p className="experts-sign-in-page__headline">{text.signInHeadline}</p>
          <p className="experts-sign-in-page__tagline">{text.signInTagline}</p>
        </div>
      </section>
      <section className="experts-sign-in-page__form">
        <div className="experts-sign-in-page__content">
          <div className="experts-sign-in-page__brand experts-sign-in-page__brand--compact">
            {brand}
          </div>
          <p className="experts-label experts-label--accent">{text.signInEyebrow}</p>
          <SignIn className="experts-sign-in--bare" />
        </div>
      </section>
    </div>
  );
};
