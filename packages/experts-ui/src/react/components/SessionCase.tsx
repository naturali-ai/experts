'use client';

import { useEffect, useId, useRef, useState } from 'react';
import {
  useExperts,
  type CaseField,
  type CaseNodeView,
  type CaseView,
  type ExpertsError,
  type SessionCaseRef,
  type UseCase,
  type UseSessionCase,
} from '../hooks.js';
import {
  actionText,
  Control,
  CreditsStop,
  fieldLabel,
  initialDraft,
  readable,
  valueOf,
  type Draft,
} from './CaseAnswers.js';
import { awaitsApproval, formatValue, Node, playbookTitle, stateText } from './Data.js';
import type { DataMessages } from './messages.js';
import { useDataText } from './strings.js';

/** How many unanswered fields are open at once, whatever the playbook's size. */
const OPEN_FIELDS = 4;
/** Up to this many answers are named in the message "Continue" sends. */
const NAMED_ANSWERS = 5;

const isSet = (field: CaseField) => field.value !== null && field.value !== undefined;
const fieldKey = (node: CaseNodeView, field: CaseField) => `${node.id}/${field.name}`;

const collects = (node: CaseNodeView) => node.kind === 'collect' && node.fields.length > 0;
const isMissing = (node: CaseNodeView, field: CaseField) => node.missing.includes(field.name);

/** The required answers asked in a case, and how many it has. */
export const caseProgress = (view: CaseView): { done: number; total: number } => {
  let done = 0;
  let total = 0;
  for (const node of view.nodes.filter(collects)) {
    for (const field of node.fields) {
      if (!field.required || !field.manual) continue;
      total += 1;
      if (!isMissing(node, field)) done += 1;
    }
  }
  return { done, total };
};

const unsetFields = (view: CaseView): ReadonlySet<string> =>
  new Set(
    view.nodes.flatMap((node) =>
      node.fields.filter((field) => !isSet(field)).map((field) => fieldKey(node, field)),
    ),
  );

/** One field, saved as the person leaves it or picks an option. */
const LiveField = (props: {
  node: CaseNodeView;
  field: CaseField;
  answers: UseCase;
  text: DataMessages;
  onSaved: () => void;
  onDraft: (unsaved: boolean) => void;
}) => {
  const { node, field, answers, text, onSaved, onDraft } = props;
  const id = useId();
  const [draft, setDraft] = useState<Draft>(() => initialDraft(field));
  const [dirty, setDirty] = useState(false);
  const [saving, setSaving] = useState(false);
  const [refused, setRefused] = useState<ExpertsError | 'invalid' | null>(null);
  // The revision the draft was started on: one the Expert wrote since is a
  // conflict, never overwritten. `undefined` once the person's own is saved.
  const [base, setBase] = useState<number | null | undefined>(undefined);
  const waiting = useRef<Draft | null>(null);
  const box = useRef<HTMLDivElement>(null);

  // An answer the Expert wrote shows here, unless the person is changing it.
  const [revision, setRevision] = useState(field.revision);
  if (field.revision !== revision) {
    setRevision(field.revision);
    if (!dirty) setDraft(initialDraft(field));
  }

  const save = async (next: Draft) => {
    // A second change waits for the first, whose revision it is written on.
    if (saving) {
      waiting.current = next;
      return;
    }
    const value = valueOf(field, next);
    if (value === undefined) {
      const cleared = typeof next === 'string' && !next.trim();
      if (cleared) {
        // An answer cannot be erased: the one saved comes back.
        setDraft(initialDraft(field));
        setDirty(false);
      }
      setRefused(cleared ? null : 'invalid');
      return;
    }
    if (JSON.stringify(value) === JSON.stringify(field.value)) {
      setDirty(false);
      setRefused(null);
      return;
    }
    setSaving(true);
    setRefused(null);
    const error = await answers.write([
      {
        node_id: node.id,
        name: field.name,
        value,
        expected_revision: dirty && base !== undefined ? base : field.revision,
      },
    ]);
    setBase(undefined);
    setSaving(false);
    setRefused(error);
    if (!error) onSaved();
    // After a conflict the field shows the answer saved now, not this draft.
    if (!waiting.current && (!error || error.code === 'PLAYBOOK_INPUT_CONFLICT')) setDirty(false);
  };

  const tell = useRef(onDraft);
  useEffect(() => {
    tell.current = onDraft;
  });
  useEffect(() => {
    if (!dirty) return;
    tell.current(true);
    return () => tell.current(false);
  }, [dirty]);

  const latest = useRef(save);
  useEffect(() => {
    latest.current = save;
  });
  useEffect(() => {
    if (saving || waiting.current === null) return;
    const next = waiting.current;
    waiting.current = null;
    void latest.current(next);
  }, [saving]);

  // Settled without a draft of the person's: what is saved is what shows.
  const [settled, setSettled] = useState(dirty);
  if (settled !== dirty) {
    setSettled(dirty);
    if (!dirty) setDraft(initialDraft(field));
  }

  const label = fieldLabel(field);
  if (!field.editable) {
    const value = formatValue(field.value, text, field.options);
    return (
      <div className="experts-case__field">
        <p className="experts-label">{label}</p>
        <p className={value === null ? 'experts-case__note' : undefined}>{value ?? text.answerInChat}</p>
      </div>
    );
  }

  const picks = field.type === 'boolean' || (field.type !== 'array' && field.options !== null);
  const change = (next: Draft) => {
    if (!dirty) setBase(field.revision);
    setDraft(next);
    setDirty(true);
    if (picks) void save(next);
  };
  return (
    <div
      ref={box}
      className="experts-case__field"
      onBlur={(event) => {
        if (!picks && dirty && !box.current?.contains(event.relatedTarget)) void save(draft);
      }}
      onKeyDown={(event) => {
        if (event.key !== 'Enter' || event.nativeEvent.isComposing || picks || !dirty) return;
        event.preventDefault();
        void save(draft);
      }}
    >
      <Control id={id} field={field} draft={draft} setDraft={change} text={text} />
      {field.description ? <p className="experts-case__note">{field.description}</p> : null}
      {refused ? (
        <p role="alert" className="experts-data__error">
          {refused === 'invalid' ? text.answerInvalid : actionText(refused, text)}
        </p>
      ) : (
        <p className="experts-case__saved" role="status">
          {saving ? text.saving : isSet(field) && !dirty ? `✓ ${text.saved}` : ''}
        </p>
      )}
    </div>
  );
};

const CurrentNode = (props: {
  node: CaseNodeView;
  unsetBefore: ReadonlySet<string>;
  answers: UseCase;
  text: DataMessages;
  onSaved: (key: string, label: string) => void;
  onDraft: (key: string, unsaved: boolean) => void;
}) => {
  const { node, unsetBefore, answers, text, onSaved, onDraft } = props;
  const [all, setAll] = useState(false);
  const open = new Set(
    node.fields
      .filter((field) => isMissing(node, field))
      .slice(0, OPEN_FIELDS)
      .map((field) => field.name),
  );
  // What was answered since the last turn started stays, so nothing moves
  // under the person's pointer and the Expert's answers are seen landing.
  const shown = node.fields.filter(
    (field) =>
      all || open.has(field.name) || (isSet(field) && unsetBefore.has(fieldKey(node, field))),
  );
  const hidden = node.fields.length - shown.length;
  return (
    <section className="experts-case__current">
      <h3 className="experts-data__heading">{node.title ?? readable(node.id)}</h3>
      {shown.map((field) => (
        <LiveField
          key={field.name}
          node={node}
          field={field}
          answers={answers}
          text={text}
          onSaved={() => onSaved(fieldKey(node, field), fieldLabel(field))}
          onDraft={(unsaved) => onDraft(fieldKey(node, field), unsaved)}
        />
      ))}
      {hidden || all ? (
        <button type="button" className="experts-link experts-case__more" onClick={() => setAll(!all)}>
          {all ? text.showLess : text.showMore(hidden)}
        </button>
      ) : null}
    </section>
  );
};

export type SessionCaseProps = {
  /** The conversation's case, from `useSessionCase()`. */
  read: UseSessionCase;
  messages?: Partial<DataMessages>;
  className?: string;
};

const caseTitle = (item: SessionCaseRef, text: DataMessages) =>
  item.playbook ? playbookTitle(item.playbook, text) : null;

/** The case as the person knows it: its playbook, and its subject when a person may have several. */
const caseName = (item: SessionCaseRef, text: DataMessages) =>
  [caseTitle(item, text), item.playbook?.per_actor ? null : item.subject]
    .filter(Boolean)
    .join(' · ');

/** The conversation's cases, to go from one to another. */
const CaseSwitch = (props: { read: UseSessionCase; shownId: string | null; text: DataMessages }) => {
  const { read, shownId, text } = props;
  const [open, setOpen] = useState(false);
  const id = useId();
  if (read.cases.length < 2) return null;
  return (
    <nav className="experts-case__switch" aria-label={text.conversationCases(read.cases.length)}>
      <button
        type="button"
        className="experts-case__toggle"
        aria-expanded={open}
        aria-controls={open ? id : undefined}
        onClick={() => setOpen(!open)}
      >
        {text.conversationCases(read.cases.length)}
      </button>
      {open ? (
        <ul id={id}>
          {read.cases.map((item) => (
            <li key={item.id}>
              <button
                type="button"
                className="experts-case__pick"
                aria-current={item.id === shownId ? 'true' : undefined}
                onClick={() => {
                  read.select(item.id);
                  setOpen(false);
                }}
              >
                <span>{caseName(item, text)}</span>
                {item.id === read.expertCase?.id ? (
                  <span className="experts-case__note">{text.expertHere}</span>
                ) : null}
              </button>
            </li>
          ))}
        </ul>
      ) : null}
    </nav>
  );
};

/** What a case had unanswered when the last turn started. */
type Start = { caseId: string; unset: ReadonlySet<string> };

/**
 * The case the conversation is working on, for the person to follow and fill
 * beside the chat: the next few answers it needs, then its other steps,
 * folded. Answers are saved as they are given, without a turn; "Continue"
 * hands them to the Expert whenever the person wants. A case stopped for lack
 * of credits says so, and "Continue" then resumes it. When the Expert moves to
 * another case while the person is answering, this one stays and says so.
 */
export const SessionCase = (props: SessionCaseProps) => {
  const { read } = props;
  const { say, turnRunning, answered: kept, keepAnswered } = useExperts();
  const text = useDataText(props.messages);
  const [editing, setEditing] = useState<string | null>(null);
  const [actedOn, setActedOn] = useState<string | null>(null);
  const [start, setStart] = useState<Start | null>(null);
  const [ran, setRan] = useState(turnRunning);
  const view = read.case;

  // Answering is being in a field, or having left one with a draft not saved.
  const inField = useRef(false);
  const drafts = useRef(new Set<string>());
  const { hold } = read;
  const report = () => hold(inField.current || drafts.current.size > 0);
  useEffect(() => () => hold(false), [hold]);
  // A field taken away while it has the focus is left without a blur.
  const box = useRef<HTMLElement>(null);
  useEffect(() => {
    if (!inField.current || box.current?.contains(document.activeElement)) return;
    inField.current = false;
    report();
  });

  if (view && start?.caseId !== view.id) {
    setStart({ caseId: view.id, unset: unsetFields(view) });
  }
  if (ran !== turnRunning) {
    setRan(turnRunning);
    if (turnRunning && view) setStart({ caseId: view.id, unset: unsetFields(view) });
  }

  const title = read.playbook ? playbookTitle(read.playbook, text) : null;
  const className = ['experts-case', props.className].filter(Boolean).join(' ');
  if (!view) {
    if (!read.playbook) return null;
    return (
      <section className={className} aria-label={title ?? text.title}>
        <CaseSwitch read={read} shownId={null} text={text} />
        <p className="experts-details__notice" role="status">
          {read.status === 'unavailable' ? text.unavailable : text.loading}
        </p>
      </section>
    );
  }
  const subject = read.playbook?.per_actor ? null : view.subject;
  const { done, total } = caseProgress(view);
  const keep = (key: string, label: string) => keepAnswered(`${view.id}/${key}`, label);

  const current = view.nodes.find((node) => collects(node) && node.missing.length > 0) ?? null;
  const needsPerson = (node: CaseNodeView) =>
    awaitsApproval(node) || node.state === 'failed' || node.state === 'rejected';
  const attention = view.nodes.filter((node) => node !== current && needsPerson(node));
  const working = view.nodes.filter((node) => node.state === 'running' || node.state === 'waiting');
  const results = view.nodes.filter((node) => node.final && node.state === 'done');
  const placed = new Set([current, ...attention, ...working, ...results]);
  const rest = view.nodes.filter((node) => !placed.has(node));
  const finished = rest.filter((node) => node.state === 'done');
  const next = rest.filter((node) => node.state !== 'done');

  const { expertCase } = read;
  const away = expertCase && expertCase.id !== view.id ? expertCase : null;
  const answered = Object.entries(kept).map(([key, label]) => {
    const item = read.cases.find((other) => key.startsWith(`${other.id}/`));
    return { label, caseId: item?.id ?? null, name: item ? caseName(item, text) || null : null };
  });
  const names = [...new Set(answered.map((item) => item.name).filter(Boolean))].join(', ');
  const offScreen = answered.some((item) => item.name && item.caseId !== view.id);
  // Answers in a case the Expert is not on say which one it is.
  const prompt = () => {
    const elsewhere = (item: (typeof answered)[number]) =>
      item.name !== null && item.caseId !== expertCase?.id;
    if (answered.length > NAMED_ANSWERS) {
      return answered.some(elsewhere)
        ? text.answeredPromptManyIn({ count: answered.length, names })
        : text.answeredPromptMany(answered.length);
    }
    return text.answeredPrompt(
      answered.map((item) => (elsewhere(item) ? `${item.label} (${item.name})` : item.label)).join(', '),
    );
  };
  const node = (item: CaseNodeView) => (
    <Node
      key={item.id}
      node={item}
      text={text}
      answering={{ answers: read, editing, setEditing }}
      refusal={actedOn === item.id && !read.pending ? read.actionError : null}
      onAct={() => setActedOn(item.id)}
      onAnswered={(field) =>
        keep(
          field ? fieldKey(item, field) : item.id,
          field ? fieldLabel(field) : (item.title ?? readable(item.id)),
        )
      }
    />
  );

  return (
    <section
      ref={box}
      className={className}
      aria-label={title ?? text.title}
      onFocus={(event) => {
        inField.current = event.target.matches('input, select, textarea');
        report();
      }}
      onBlur={() => {
        inField.current = false;
        report();
      }}
    >
      <CaseSwitch read={read} shownId={view.id} text={text} />
      {away ? (
        <div className="experts-case__away" role="status">
          <span>{text.expertMoved(caseName(away, text))}</span>
          <button type="button" className="experts-link" onClick={() => read.select(away.id)}>
            {text.goToExpert}
          </button>
        </div>
      ) : null}
      <CreditsStop key={view.id} answers={read} text={text} onResume={() => setActedOn(null)} />
      <header className="experts-case__header">
        {subject && title ? <p className="experts-label experts-label--accent">{title}</p> : null}
        <h2 className="experts-details__title">{subject ?? title}</h2>
        {total ? (
          <>
            <p className="experts-case__note">{text.progress({ done, total })}</p>
            <progress className="experts-case__progress" value={done} max={total} aria-label={text.progress({ done, total })} />
          </>
        ) : null}
      </header>
      <div className="experts-case__body">
        {attention.map(node)}
        {current ? (
          <CurrentNode
            key={`${view.id}/${current.id}`}
            node={current}
            unsetBefore={start?.unset ?? new Set()}
            answers={read}
            text={text}
            onSaved={keep}
            onDraft={(key, unsaved) => {
              if (unsaved) drafts.current.add(key);
              else drafts.current.delete(key);
              report();
            }}
          />
        ) : null}
        {working.length ? (
          <ul className="experts-case__steps" role="status">
            {working.map((item) => (
              <li key={item.id}>
                {item.title ?? readable(item.id)} · {stateText(item, view, text)}
              </li>
            ))}
          </ul>
        ) : null}
        {results.map(node)}
        {finished.length ? (
          <details className="experts-case__group">
            <summary>✓ {text.stepsDone(finished.length)}</summary>
            {finished.map(node)}
          </details>
        ) : null}
        {next.length ? (
          <details className="experts-case__group">
            <summary>○ {text.stepsNext(next.length)}</summary>
            <ul className="experts-case__steps">
              {next.map((item) => (
                <li key={item.id}>{item.title ?? readable(item.id)}</li>
              ))}
            </ul>
          </details>
        ) : null}
      </div>
      {/* The Expert's turn would be refused too while the case is stopped. */}
      {answered.length && view.paused !== 'credits' ? (
        <footer className="experts-case__footer">
          <span role="status">
            {offScreen
              ? text.answersSavedIn({ count: answered.length, names })
              : text.answersSaved(answered.length)}
          </span>
          <button
            type="button"
            className="experts-button"
            disabled={turnRunning || read.pending}
            onClick={() => say(prompt())}
          >
            {text.continueCase}
          </button>
        </footer>
      ) : null}
    </section>
  );
};
