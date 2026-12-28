'use client';

import { useState, type FormEvent } from 'react';
import {
  useOptionalExperts,
  useSignIn,
  type SignedInActor,
  type UseSignIn,
  type UseSignInOptions,
} from '../hooks.js';
import type { ErrorMessages, SignInMessages } from './messages.js';
import { errorText, useSignInText } from './strings.js';

export type SignInProps = UseSignInOptions & {
  /** Overrides any of the default strings. */
  messages?: Partial<SignInMessages>;
  /** Overrides the text shown for an error code. */
  errorMessages?: Partial<ErrorMessages>;
  className?: string;
};

type ViewProps = Pick<SignInProps, 'messages' | 'errorMessages' | 'className'> & {
  signIn: UseSignIn;
};

const Standalone = (props: SignInProps) => {
  const signIn = useSignIn({
    basePath: props.basePath,
    fetch: props.fetch,
    onSignedIn: props.onSignedIn,
    onSignedOut: props.onSignedOut,
  });
  return <SignInView {...props} signIn={signIn} />;
};

/**
 * The sign-in card: a button per provider the handler names, then the
 * email-and-code form when the handler allows it. Inside `<ExpertsProvider>` it signs in the
 * provider's person; on its own it keeps its own state.
 */
export const SignIn = (props: SignInProps) => {
  const experts = useOptionalExperts();
  return experts ? <SignInView {...props} signIn={experts.auth} /> : <Standalone {...props} />;
};

const SignInView = (props: ViewProps) => {
  const { signIn } = props;
  const { text, errors } = useSignInText(props.messages, props.errorMessages);
  const [emailInput, setEmailInput] = useState('');
  const [code, setCode] = useState('');
  const message = errorText(errors, signIn.error?.code);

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

  const error = message ? (
    <p role="alert" className="experts-sign-in__error">
      {message}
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

  const { providers, email: emailSignIn } = signIn.methods;
  const providerButtons = providers.map((provider) => (
    <button
      key={provider.id}
      type="button"
      className="experts-button experts-sign-in__provider"
      disabled={signIn.pending}
      onClick={() => signIn.continueWith(provider.id)}
    >
      {signIn.pending ? text.redirecting : text.continueWith(provider.name)}
    </button>
  ));

  if (!emailSignIn) {
    return (
      <div className={className}>
        <h2 className="experts-sign-in__title">{text.title}</h2>
        {error}
        {providerButtons}
      </div>
    );
  }

  return (
    <form className={className} onSubmit={(event) => void onSendCode(event)}>
      <h2 className="experts-sign-in__title">{text.title}</h2>
      {providers.length > 0 ? (
        <>
          {providerButtons}
          <p className="experts-sign-in__or">{text.or}</p>
        </>
      ) : null}
      <p className="experts-sign-in__notice">{text.intro}</p>
      <label className="experts-field">
        <span className="experts-field__label">{text.emailLabel}</span>
        <input
          key="email"
          className="experts-input"
          name="email"
          type="email"
          autoComplete="email"
          required
          autoFocus={providers.length === 0}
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
