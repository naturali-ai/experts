import { useState, type ReactNode } from 'react';
import { ExpertsProvider, LocaleProvider, ToastProvider } from '@naturali/experts-ui/react';
import { BASE_PATH, createHandler, type Answers } from './handler.js';

/** What `<ExpertsApp/>` puts around its parts, for a part shown alone. */
export const Provided = (props: {
  answers?: Answers;
  sessionId?: string;
  locale: string;
  children: ReactNode;
}) => {
  const [handler] = useState(() => createHandler(props.answers));
  const [sessionId, setSessionId] = useState(props.sessionId ?? null);
  return (
    <LocaleProvider locale={props.locale} onLocaleChange={() => {}}>
      <ExpertsProvider
        basePath={BASE_PATH}
        fetch={handler}
        sessionId={sessionId}
        onSelectSession={setSessionId}
      >
        <ToastProvider>
          <div className="experts-app" lang={props.locale}>
            {props.children}
          </div>
        </ToastProvider>
      </ExpertsProvider>
    </LocaleProvider>
  );
};
