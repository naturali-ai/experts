'use client';

import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type ComponentType,
  type FormEvent,
  type KeyboardEvent,
} from 'react';
import { UNPAYABLE_CODE } from '../../shared/credits.js';
import { useApprovalsOf } from '../approvals.js';
import { useChat, useOptionalExperts, type UseChatOptions } from '../hooks.js';
import { InlineRegistry, InlineViewsContext, MessagePositionContext } from '../inlineViews.js';
import { ApprovalCard } from './ApprovalCard.js';
import { useBuyCredits } from './buyCredits.js';
import { SendIcon } from './icons.js';
import { MessageContent, type MessageContentProps } from './MessageContent.js';
import type { ChatMessages, ErrorMessages } from './messages.js';
import { useChatParts, type ChatPageComponents } from './parts.js';
import { useStickToEnd } from '../useStickToEnd.js';
import { fillSlots } from './slots.js';
import { ChatTextContext, errorText, useChatText } from './strings.js';

export type ChatProps = Pick<UseChatOptions, 'basePath' | 'fetch'> & {
  /** Overrides any of the default strings. */
  messages?: Partial<ChatMessages>;
  /** Overrides the text shown for an error code. */
  errorMessages?: Partial<ErrorMessages>;
  /**
   * Renders one message's content; by default the person's text, and the
   * assistant's Markdown with its view links and citations.
   */
  MessageContent?: ComponentType<MessageContentProps>;
  /**
   * Where the person buys credits, linked from the out-of-credits refusal;
   * default the provider's `buyCreditsUrl`, or the Credits page when the
   * project sells packages.
   */
  buyCreditsUrl?: string;
  className?: string;
};

const DEFAULT_PARTS: Pick<ChatPageComponents, 'MessageContent' | 'ApprovalCard'> = {
  MessageContent,
  ApprovalCard,
};

/**
 * The conversation. Inside `<ExpertsProvider>` it shows the selected session
 * and selects each session it opens, and leaves the header to the page
 * (`<ChatHeader/>`); on its own it resumes the person's latest open session
 * under a header of its own.
 */
export const Chat = (props: ChatProps) => {
  const experts = useOptionalExperts();
  const parts = useChatParts();
  const { MessageContent: Content, ApprovalCard: Card } = fillSlots(DEFAULT_PARTS, {
    ApprovalCard: parts.ApprovalCard ?? ApprovalCard,
    MessageContent: props.MessageContent ?? parts.MessageContent ?? MessageContent,
  });
  const chat = useChat(
    experts
      ? {
          basePath: experts.basePath,
          fetch: experts.handler.fetch,
          sessionId: experts.sessionId,
          onSessionOpened: experts.sessionOpened,
          onTurnStarted: experts.turnStarted,
          onTurnResumed: experts.turnResumed,
          onTurnEnded: experts.turnEnded,
        }
      : { basePath: props.basePath, fetch: props.fetch },
  );
  const waiting = useApprovalsOf(experts);
  // The request a "yes" answers: only one the person has in front of them.
  const invited = waiting.approvals.find((item) => item.accepts_reply)?.id;
  const { text, errors } = useChatText(props.messages, props.errorMessages);
  const [draft, setDraft] = useState('');
  // Which message renders each inline view: the first that cites it.
  const [inlineViews] = useState(() => new InlineRegistry());
  const end = useRef<HTMLLIElement>(null);

  const scroller = useRef<HTMLDivElement>(null);
  const { messages, reply, status } = chat;
  const change = useMemo(() => ({ messages, reply, status }), [messages, reply, status]);
  const { follow } = useStickToEnd({ scroller, end, change });
  // Another conversation opens at its end.
  useLayoutEffect(follow, [chat.sessionId, follow]);

  const fresh = chat.status === 'ready' && !chat.sessionId && !chat.pending;
  const { send: sendMessage } = chat;
  const send = useCallback(
    async (message: string, approvalId?: string) => {
      follow();
      return sendMessage(message, { approvalId });
    },
    [follow, sendMessage],
  );
  useEffect(() => {
    if (!fresh || !experts) return;
    const asked = experts.takeAsked();
    if (asked) void send(asked);
  }, [experts, fresh, send]);

  const idle = chat.status === 'ready' && !!chat.sessionId && !chat.pending;
  useEffect(() => {
    if (!idle || !experts || !chat.sessionId) return;
    const said = experts.takeSaid(chat.sessionId);
    if (said) void send(said);
  }, [chat.sessionId, experts, idle, send]);

  const message = errorText(errors, chat.error?.code);
  const buy = useBuyCredits({
    url: props.buyCreditsUrl,
    wanted: chat.error?.code === UNPAYABLE_CODE,
  });
  const error = message ? (
    <p role="alert" className="experts-chat__error">
      {message}
      {buy ? (
        <>
          {' '}
          <a className="experts-link experts-chat__buy" {...buy}>
            {text.buyCredits}
          </a>
        </>
      ) : null}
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
    if (!(await send(draftMessage, invited))) setDraft((current) => current || draftMessage);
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

  const empty = chat.messages.length === 0 && chat.reply === null;

  return (
    <ChatTextContext.Provider value={text}>
      <section className={className}>
        {experts ? null : (
          <header className="experts-chat__header">
            <h2 className="experts-chat__title">{text.title}</h2>
            {newButton}
          </header>
        )}
        <div ref={scroller} className="experts-chat__scroll">
          {empty ? (
            <p className="experts-chat__notice experts-chat__empty">{text.empty}</p>
          ) : (
            <InlineViewsContext.Provider value={inlineViews}>
              <ol className="experts-chat__messages" aria-live="polite">
                {chat.messages.map((item, index) => (
                  <li
                    key={item.id}
                    className={`experts-chat__message experts-chat__message--${item.role}`}
                  >
                    <span className="experts-chat__author">
                      {item.role === 'user' ? text.you : text.expert}
                    </span>
                    <div className="experts-chat__content">
                      <MessagePositionContext.Provider value={index}>
                        <Content message={item} />
                      </MessagePositionContext.Provider>
                    </div>
                  </li>
                ))}
                {chat.reply !== null ? (
                  <li
                    className="experts-chat__message experts-chat__message--assistant"
                    aria-busy="true"
                  >
                    <span className="experts-chat__author">{text.expert}</span>
                    {chat.reply ? (
                      <div className="experts-chat__content">
                        <MessagePositionContext.Provider value={chat.messages.length}>
                          <Content
                            message={{ id: 'reply', role: 'assistant', content: chat.reply }}
                            streaming
                          />
                        </MessagePositionContext.Provider>
                      </div>
                    ) : (
                      <p className="experts-chat__thinking">{text.thinking}</p>
                    )}
                  </li>
                ) : null}
                <li ref={end} className="experts-chat__end" aria-hidden="true" />
              </ol>
            </InlineViewsContext.Provider>
          )}
        </div>
        {chat.awaiting ? (
          <p className="experts-chat__awaiting" role="status">
            {text.awaiting}
          </p>
        ) : null}
        {waiting.approvals.length ? (
          <div className="experts-chat__approvals" aria-live="polite">
            {waiting.approvals.map((approval) => (
              <Card
                key={approval.id}
                approval={approval}
                answers={waiting}
                onAnswered={(decision) => chat.follow({ expected: decision === 'approve' })}
              />
            ))}
          </div>
        ) : null}
        {error}
        <form className="experts-chat__form" onSubmit={onSubmit}>
          <div className="experts-chat__box">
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
            <div className="experts-chat__tools">
              <button
                type="submit"
                className="experts-button experts-chat__send"
                disabled={chat.pending || !draft.trim()}
                aria-label={chat.pending ? text.sending : text.send}
              >
                <SendIcon />
              </button>
            </div>
          </div>
        </form>
      </section>
    </ChatTextContext.Provider>
  );
};
