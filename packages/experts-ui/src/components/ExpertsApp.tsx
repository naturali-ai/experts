'use client';

import { useMemo, type ComponentType, type ReactNode } from 'react';
import { ExpertsProvider, useExperts, type ExpertsProviderProps } from '../react/index.js';
import { AccountMenu } from './AccountMenu.js';
import { AppShell } from './AppShell.js';
import { Brand } from './Brand.js';
import { Chat } from './Chat.js';
import type { ErrorMessages, ExpertsMessages } from './messages.js';
import { SessionActions } from './SessionActions.js';
import { SessionList } from './SessionList.js';
import { SessionTools } from './SessionTools.js';
import { SignedIn, SignedOut } from './SignedIn.js';
import { SignInPage } from './SignInPage.js';
import { StringsContext, useShellText } from './strings.js';

/**
 * The parts `<ExpertsApp/>` renders. Each reads what it needs from
 * `useExperts()`; `null` leaves an optional part out.
 */
export type ExpertsAppComponents = {
  Brand: ComponentType | null;
  SignInPage: ComponentType<{ brand?: ReactNode }>;
  SessionActions: ComponentType | null;
  SessionList: ComponentType | null;
  AccountMenu: ComponentType | null;
  Chat: ComponentType;
  /** The right sidebar; `null` renders two columns. */
  SessionTools: ComponentType | null;
};

export type ExpertsAppProps = Pick<
  ExpertsProviderProps,
  'basePath' | 'onSignedIn' | 'onSignedOut'
> & {
  /** Overrides strings, by part. */
  messages?: Partial<ExpertsMessages>;
  /** Overrides the text shown for an error code, in every part. */
  errorMessages?: Partial<ErrorMessages>;
  /** Replaces or removes parts. */
  components?: Partial<ExpertsAppComponents>;
  className?: string;
};

const DEFAULT_COMPONENTS: ExpertsAppComponents = {
  Brand,
  SignInPage,
  SessionActions,
  SessionList,
  AccountMenu,
  Chat,
  SessionTools,
};

const Loading = () => {
  const { auth } = useExperts();
  const text = useShellText();
  return auth.status === 'loading' ? (
    <p className="experts-app__loading" aria-busy="true">
      {text.loading}
    </p>
  ) : null;
};

/**
 * The whole page: sign-in for a signed-out person, then the session list, the
 * chat and the session's tools. The open session is the URL's `?session=`.
 */
export const ExpertsApp = (props: ExpertsAppProps) => {
  const parts = { ...DEFAULT_COMPONENTS, ...props.components };
  const strings = useMemo(
    () => ({ messages: props.messages ?? {}, errorMessages: props.errorMessages ?? {} }),
    [props.messages, props.errorMessages],
  );
  const brand = parts.Brand ? <parts.Brand /> : null;
  const className = ['experts-app', props.className].filter(Boolean).join(' ');

  return (
    <StringsContext.Provider value={strings}>
      <ExpertsProvider
        basePath={props.basePath}
        onSignedIn={props.onSignedIn}
        onSignedOut={props.onSignedOut}
      >
        <div className={className}>
          <Loading />
          <SignedOut>
            <parts.SignInPage brand={brand ?? undefined} />
          </SignedOut>
          <SignedIn>
            <AppShell
              brand={brand}
              left={
                <>
                  {brand ? <div className="experts-shell__brand">{brand}</div> : null}
                  {parts.SessionActions ? <parts.SessionActions /> : null}
                  {parts.SessionList ? <parts.SessionList /> : null}
                  {parts.AccountMenu ? <parts.AccountMenu /> : null}
                </>
              }
              right={parts.SessionTools ? <parts.SessionTools /> : undefined}
            >
              <parts.Chat />
            </AppShell>
          </SignedIn>
        </div>
      </ExpertsProvider>
    </StringsContext.Provider>
  );
};
