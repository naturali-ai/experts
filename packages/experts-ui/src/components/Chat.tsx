'use client';

import { useEffect, useRef, useState, type FormEvent, type KeyboardEvent } from 'react';
import { useChat, useOptionalExperts, type UseChatOptions } from '../react/index.js';
import { SendIcon } from './icons.js';
import type { ChatMessages, ErrorMessages } from './messages.js';
import { RichText } from './RichText.js';
import { errorText, useChatText } from './strings.js';

export type ChatProps = Pick<UseChatOptions, 'basePath'> & {
  /** Overrides any of the default strings. */
  messages?: Partial<ChatMessages>;
  /** Overrides the text shown for an error code. */
  errorMessages?: Partial<ErrorMessages>;
  className?: string;
};

/**
 * The conversation. Inside `<ExpertsProvider>` it shows the selected session
 * and selects each session it opens; on its own it resumes the person's
 * latest open session.
 */
export const Chat = (props: ChatProps) => {
  const experts = useOptionalExperts();
  const chat = useChat(
    experts
      ? {
          basePath: experts.basePath,
          sessionId: experts.sessionId,
          onSessionOpened: experts.sessionOpened,
        }
      : { basePath: props.basePath },
  );
  const { text, errors } = useChatText(props.messages, props.errorMessages);
  const [draft, setDraft] = useState('');
  const end = useRef<HTMLLIElement>(null);

  useEffect(() => {
    end.current?.scrollIntoView?.({ block: 'end' });
  }, [chat.messages, chat.reply]);

  const fresh = chat.status === 'ready' && !chat.sessionId && !chat.pending;
  const { send } = chat;
  useEffect(() => {
    if (!fresh || !experts) return;
    const asked = experts.takeAsked();
    if (asked) void send(asked);
  }, [experts, fresh, send]);

  const message = errorText(errors, chat.error?.code);
  const error = message ? (
    <p role="alert" className="experts-chat__error">
      {message}
    </p>
  ) : null;

  const newConversation = experts
    ? chat.sessionId
      ? () => experts.selectSession(null)
      : null
    : () => void chat.newConversation();
  const newButton = newConversation ? (
    <button
      type="button"
      className="experts-link"
      disabled={chat.pending}
      onClick={newConversation}
    >
      {text.newConversation}
    </button>
  ) : null;

  const className = ['experts-chat', props.className].filter(Boolean).join(' ');

  if (chat.status !== 'ready') {
    return (
      <section className={className} aria-busy={chat.status === 'loading'}>
        {chat.status === 'loading' ? (
          <p className="experts-chat__notice">{text.loading}</p>
        ) : (
          <div className="experts-chat__notice">
            {error}
            {experts ? newButton : null}
          </div>
        )}
      </section>
    );
  }

  const submit = async () => {
    const draftMessage = draft;
    if (!draftMessage.trim() || chat.pending) return;
    setDraft('');
    if (!(await chat.send(draftMessage))) setDraft((current) => current || draftMessage);
  };

  const onSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    void submit();
  };

  const onKeyDown = (event: KeyboardEvent<HTMLTextAreaElement>) => {
    if (event.key === 'Enter' && !event.shiftKey && !event.nativeEvent.isComposing) {
      event.preventDefault();
      void submit();
    }
  };

  const title = experts
    ? chat.sessionId
      ? (experts.session?.name ?? text.title)
      : text.newTitle
    : text.title;
  const empty = chat.messages.length === 0 && chat.reply === null;

  return (
    <section className={className}>
      <header className="experts-chat__header">
        <h2 className="experts-chat__title">{title}</h2>
        {newButton}
      </header>
      <div className="experts-chat__scroll">
        {empty ? (
          <p className="experts-chat__notice experts-chat__empty">{text.empty}</p>
        ) : (
          <ol className="experts-chat__messages" aria-live="polite">
            {chat.messages.map((item) => (
              <li
                key={item.id}
                className={`experts-chat__message experts-chat__message--${item.role}`}
              >
                <span className="experts-chat__author">
                  {item.role === 'user' ? text.you : text.expert}
                </span>
                <p className="experts-chat__content">
                  <RichText text={item.content} />
                </p>
              </li>
            ))}
            {chat.reply !== null ? (
              <li
                className="experts-chat__message experts-chat__message--assistant"
                aria-busy="true"
              >
                <span className="experts-chat__author">{text.expert}</span>
                {chat.reply ? (
                  <p className="experts-chat__content">
                    <RichText text={chat.reply} />
                  </p>
                ) : (
                  <p className="experts-chat__thinking">{text.thinking}</p>
                )}
              </li>
            ) : null}
            <li ref={end} className="experts-chat__end" aria-hidden="true" />
          </ol>
        )}
      </div>
      {error}
      <form className="experts-chat__form" onSubmit={onSubmit}>
        <label className="experts-field">
          <span className="experts-field__label">{text.messageLabel}</span>
          <textarea
            className="experts-input experts-chat__input"
            name="message"
            rows={2}
            placeholder={text.messagePlaceholder}
            value={draft}
            onChange={(event) => setDraft(event.target.value)}
            onKeyDown={onKeyDown}
          />
        </label>
        <button
          type="submit"
          className="experts-button experts-chat__send"
          disabled={chat.pending}
          aria-label={chat.pending ? text.sending : text.send}
        >
          <SendIcon />
        </button>
      </form>
    </section>
  );
};
