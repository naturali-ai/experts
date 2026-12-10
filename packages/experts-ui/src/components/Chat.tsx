'use client';

import { useEffect, useRef, useState, type FormEvent, type KeyboardEvent } from 'react';
import { useChat, type UseChatOptions } from '../react/index.js';
import {
  DEFAULT_CHAT_ERROR_MESSAGES,
  DEFAULT_CHAT_MESSAGES,
  type ChatMessages,
  type ErrorMessages,
} from './messages.js';

export type ChatProps = UseChatOptions & {
  /** Overrides any of the default strings. */
  messages?: Partial<ChatMessages>;
  /** Overrides the text shown for an error code. */
  errorMessages?: Partial<ErrorMessages>;
  className?: string;
};

export const Chat = (props: ChatProps) => {
  const chat = useChat({ basePath: props.basePath });
  const text = { ...DEFAULT_CHAT_MESSAGES, ...props.messages };
  const errors = { ...DEFAULT_CHAT_ERROR_MESSAGES, ...props.errorMessages };
  const [draft, setDraft] = useState('');
  const end = useRef<HTMLLIElement>(null);

  useEffect(() => {
    end.current?.scrollIntoView?.({ block: 'end' });
  }, [chat.messages, chat.reply]);

  const errorText = chat.error
    ? (errors[chat.error.code] ?? errors.DEFAULT ?? DEFAULT_CHAT_ERROR_MESSAGES.DEFAULT)
    : null;
  const error = errorText ? (
    <p role="alert" className="experts-chat__error">
      {errorText}
    </p>
  ) : null;

  const className = ['experts-chat', props.className].filter(Boolean).join(' ');

  if (chat.status !== 'ready') {
    return (
      <section className={className} aria-busy={chat.status === 'loading'}>
        {chat.status === 'loading' ? (
          <p className="experts-chat__notice">{text.loading}</p>
        ) : (
          error
        )}
      </section>
    );
  }

  const submit = async () => {
    const message = draft;
    if (!message.trim() || chat.pending) return;
    setDraft('');
    if (!(await chat.send(message))) setDraft((current) => current || message);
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

  return (
    <section className={className}>
      <header className="experts-chat__header">
        <h2 className="experts-chat__title">{text.title}</h2>
        <button
          type="button"
          className="experts-link"
          disabled={chat.pending}
          onClick={() => void chat.newConversation()}
        >
          {text.newConversation}
        </button>
      </header>
      {chat.messages.length === 0 && chat.reply === null ? (
        <p className="experts-chat__notice">{text.empty}</p>
      ) : (
        <ol className="experts-chat__messages" aria-live="polite">
          {chat.messages.map((message) => (
            <li
              key={message.id}
              className={`experts-chat__message experts-chat__message--${message.role}`}
            >
              <span className="experts-chat__author">
                {message.role === 'user' ? text.you : text.expert}
              </span>
              <p className="experts-chat__content">{message.content}</p>
            </li>
          ))}
          {chat.reply !== null ? (
            <li
              className="experts-chat__message experts-chat__message--assistant"
              aria-busy="true"
            >
              <span className="experts-chat__author">{text.expert}</span>
              <p className="experts-chat__content">{chat.reply || text.thinking}</p>
            </li>
          ) : null}
          <li ref={end} className="experts-chat__end" aria-hidden="true" />
        </ol>
      )}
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
        <button type="submit" className="experts-button" disabled={chat.pending}>
          {chat.pending ? text.sending : text.send}
        </button>
      </form>
    </section>
  );
};
