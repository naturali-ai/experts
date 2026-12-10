'use client';

import { useState, type FormEvent } from 'react';
import { useSignIn, type SignedInActor, type UseSignInOptions } from '../react/index.js';
import {
  DEFAULT_ERROR_MESSAGES,
  DEFAULT_SIGN_IN_MESSAGES,
  type ErrorMessages,
  type SignInMessages,
} from './messages.js';

export type SignInProps = UseSignInOptions & {
  /** Overrides any of the default strings. */
  messages?: Partial<SignInMessages>;
  /** Overrides the text shown for an error code. */
  errorMessages?: Partial<ErrorMessages>;
  className?: string;
};

export const SignIn = (props: SignInProps) => {
  const signIn = useSignIn({
    basePath: props.basePath,
    onSignedIn: props.onSignedIn,
    onSignedOut: props.onSignedOut,
  });
  const text = { ...DEFAULT_SIGN_IN_MESSAGES, ...props.messages };
  const errors = { ...DEFAULT_ERROR_MESSAGES, ...props.errorMessages };
  const [emailInput, setEmailInput] = useState('');
  const [code, setCode] = useState('');

  const errorText = signIn.error
    ? (errors[signIn.error.code] ?? errors.DEFAULT ?? DEFAULT_ERROR_MESSAGES.DEFAULT)
    : null;

  const onSendCode = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (await signIn.sendCode(emailInput)) setCode('');
  };

  const onVerify = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    await signIn.verifyCode(code);
  };

  const onChangeEmail = () => {
    setCode('');
    signIn.changeEmail();
  };

  const className = ['experts-sign-in', props.className].filter(Boolean).join(' ');

  if (signIn.status === 'loading') {
    return (
      <div className={className} aria-busy="true">
        <p className="experts-sign-in__notice">{text.loading}</p>
      </div>
    );
  }

  if (signIn.status === 'signed-in') {
    return (
      <div className={className}>
        <p className="experts-sign-in__notice">{text.signedIn}</p>
        <button
          type="button"
          className="experts-button"
          disabled={signIn.pending}
          onClick={() => void signIn.signOut()}
        >
          {text.signOut}
        </button>
      </div>
    );
  }

  const error = errorText ? (
    <p role="alert" className="experts-sign-in__error">
      {errorText}
    </p>
  ) : null;

  if (signIn.status === 'code-sent') {
    return (
      <form className={className} onSubmit={(event) => void onVerify(event)}>
        <h2 className="experts-sign-in__title">{text.title}</h2>
        <p className="experts-sign-in__notice">{text.codeSent(signIn.email)}</p>
        <label className="experts-field">
          <span className="experts-field__label">{text.codeLabel}</span>
          <input
            key="code"
            className="experts-input experts-input--code"
            name="code"
            inputMode="numeric"
            autoComplete="one-time-code"
            required
            autoFocus
            value={code}
            onChange={(event) => setCode(event.target.value)}
          />
        </label>
        {error}
        <button type="submit" className="experts-button" disabled={signIn.pending}>
          {signIn.pending ? text.verifying : text.verify}
        </button>
        <div className="experts-sign-in__links">
          <button type="button" className="experts-link" onClick={onChangeEmail}>
            {text.changeEmail}
          </button>
          <button
            type="button"
            className="experts-link"
            disabled={signIn.pending}
            onClick={() => void signIn.resendCode()}
          >
            {text.resend}
          </button>
        </div>
      </form>
    );
  }

  return (
    <form className={className} onSubmit={(event) => void onSendCode(event)}>
      <h2 className="experts-sign-in__title">{text.title}</h2>
      <label className="experts-field">
        <span className="experts-field__label">{text.emailLabel}</span>
        <input
          key="email"
          className="experts-input"
          name="email"
          type="email"
          autoComplete="email"
          required
          autoFocus
          placeholder={text.emailPlaceholder}
          value={emailInput}
          onChange={(event) => setEmailInput(event.target.value)}
        />
      </label>
      {error}
      <button type="submit" className="experts-button" disabled={signIn.pending}>
        {signIn.pending ? text.sending : text.sendCode}
      </button>
    </form>
  );
};

export type { SignedInActor };
