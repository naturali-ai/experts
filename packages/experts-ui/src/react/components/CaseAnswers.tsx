'use client';

import { useId, useState, type FormEvent } from 'react';
import type { CaseField, CaseNodeView, ExpertsError, UseCase } from '../hooks.js';
import { useBuyCredits } from './buyCredits.js';
import type { DataMessages } from './messages.js';

/** `receita_bruta` → `Receita bruta`. */
export const readable = (name: string): string => {
  const words = name.replace(/[_-]+/g, ' ').trim();
  return words ? words.charAt(0).toUpperCase() + words.slice(1) : name;
};

export const fieldLabel = (field: CaseField) => field.title ?? readable(field.name);

/** What the person reads for the last write or confirmation naturali refused. */
export const actionText = (error: ExpertsError, text: DataMessages): string => {
  switch (error.code) {
    case 'PLAYBOOK_INPUT_CONFLICT':
      return text.conflict;
    case 'PLAYBOOK_INPUT_INVALID':
    case 'VALIDATION_FAILED':
      return text.answerInvalid;
    case 'DECISION_NOT_PENDING':
    case 'DECISION_EXPIRED':
      return text.decisionClosed;
    default:
      return text.saveFailed;
  }
};

/** A case stopped for lack of credits: where to buy them, and what continues it. */
export const CreditsStop = (props: {
  answers: UseCase;
  text: DataMessages;
  onResume: () => void;
}) => {
  const { answers, text } = props;
  const wanted = answers.case?.paused === 'credits';
  const buy = useBuyCredits({ wanted });
  const [resuming, setResuming] = useState(false);
  const [failed, setFailed] = useState(false);
  if (!wanted) return null;

  const resume = async () => {
    props.onResume();
    setFailed(false);
    setResuming(true);
    setFailed((await answers.resume()) !== null);
    setResuming(false);
  };

  return (
    <div className="experts-case-stop">
      <p role="status">{text.outOfCredits}</p>
      <div className="experts-data__actions">
        {/* A field being saved does not disable it: the click that left the field counts. */}
        <button
          type="button"
          className="experts-button"
          disabled={resuming}
          onClick={() => void resume()}
        >
          {text.resumeCase}
        </button>
        {buy ? (
          <a className="experts-link" {...buy}>
            {text.buyCredits}
          </a>
        ) : null}
      </div>
      {failed ? (
        <p role="alert" className="experts-data__error">
          {text.resumeFailed}
        </p>
      ) : null}
    </div>
  );
};

export type Draft = string | string[];

export const initialDraft = (field: CaseField): Draft => {
  if (field.type === 'array') {
    return Array.isArray(field.value) ? field.value.filter((item) => typeof item === 'string') : [];
  }
  if (field.value === null || field.value === undefined) return '';
  return String(field.value);
};

// `undefined` is a draft the schema's type cannot hold.
export const valueOf = (field: CaseField, draft: Draft): unknown => {
  if (Array.isArray(draft)) return draft;
  if (field.type === 'boolean') return draft === 'true' ? true : draft === 'false' ? false : undefined;
  if (field.type === 'number' || field.type === 'integer') {
    const number = Number(draft.trim().replace(',', '.'));
    if (!draft.trim() || !Number.isFinite(number)) return undefined;
    return field.type === 'integer' && !Number.isInteger(number) ? undefined : number;
  }
  return draft.trim() ? draft.trim() : undefined;
};

const optionLabel = (field: CaseField, value: string) => field.options?.[value] ?? readable(value);

export const Control = (props: {
  id: string;
  field: CaseField;
  draft: Draft;
  setDraft: (draft: Draft) => void;
  text: DataMessages;
  autoFocus?: boolean;
}) => {
  const { id, field, draft, setDraft, text } = props;
  const label = fieldLabel(field);
  if (field.type === 'array' && field.options) {
    const chosen = Array.isArray(draft) ? draft : [];
    return (
      <fieldset className="experts-data__choices">
        <legend className="experts-label">{label}</legend>
        {Object.keys(field.options).map((value) => (
          <label key={value} className="experts-data__choice">
            <input
              type="checkbox"
              checked={chosen.includes(value)}
              onChange={(event) =>
                setDraft(
                  event.target.checked
                    ? Object.keys(field.options ?? {}).filter((item) => item === value || chosen.includes(item))
                    : chosen.filter((item) => item !== value),
                )
              }
            />
            {optionLabel(field, value)}
          </label>
        ))}
      </fieldset>
    );
  }
  if (field.type === 'boolean') {
    return (
      <fieldset className="experts-data__choices">
        <legend className="experts-label">{label}</legend>
        {(['true', 'false'] as const).map((value) => (
          <label key={value} className="experts-data__choice">
            <input
              type="radio"
              name={id}
              checked={draft === value}
              onChange={() => setDraft(value)}
            />
            {value === 'true' ? text.yes : text.no}
          </label>
        ))}
      </fieldset>
    );
  }
  const value = typeof draft === 'string' ? draft : '';
  return (
    <>
      <label className="experts-label" htmlFor={id}>
        {label}
      </label>
      {field.options ? (
        <select
          id={id}
          className="experts-input"
          value={value}
          onChange={(event) => setDraft(event.target.value)}
        >
          <option value="" disabled>
            {text.choose}
          </option>
          {Object.keys(field.options).map((option) => (
            <option key={option} value={option}>
              {optionLabel(field, option)}
            </option>
          ))}
        </select>
      ) : (
        <input
          id={id}
          className="experts-input"
          type={field.format === 'date' ? 'date' : 'text'}
          inputMode={field.type === 'number' || field.type === 'integer' ? 'decimal' : undefined}
          value={value}
          autoFocus={props.autoFocus}
          onChange={(event) => setDraft(event.target.value)}
        />
      )}
    </>
  );
};

/** One answer's editor: saves on the revision read, then closes. */
export const FieldEditor = (props: {
  nodeId: string;
  field: CaseField;
  answers: UseCase;
  text: DataMessages;
  onDone: () => void;
  onSaved?: () => void;
}) => {
  const { nodeId, field, answers, text, onDone } = props;
  const id = useId();
  const [draft, setDraft] = useState<Draft>(() => initialDraft(field));
  const [invalid, setInvalid] = useState(false);

  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const value = valueOf(field, draft);
    if (value === undefined) {
      setInvalid(true);
      return;
    }
    setInvalid(false);
    const refused = await answers.write([
      { node_id: nodeId, name: field.name, value, expected_revision: field.revision },
    ]);
    if (!refused) props.onSaved?.();
    // After a conflict the case shows the answer saved now, not this draft.
    if (!refused || refused.code === 'PLAYBOOK_INPUT_CONFLICT') onDone();
  };

  return (
    <form className="experts-data__editor" onSubmit={(event) => void submit(event)}>
      <Control id={id} field={field} draft={draft} setDraft={setDraft} text={text} autoFocus />
      {field.description ? <p className="experts-data__description">{field.description}</p> : null}
      {invalid ? (
        <p role="alert" className="experts-data__error">
          {text.answerInvalid}
        </p>
      ) : null}
      <div className="experts-data__actions">
        <button type="submit" className="experts-button" disabled={answers.pending}>
          {text.save}
        </button>
        <button type="button" className="experts-link" onClick={onDone}>
          {text.cancel}
        </button>
      </div>
    </form>
  );
};

/** A decision node's approval, or its rejection with a reason. */
export const ConfirmActions = (props: {
  node: CaseNodeView;
  answers: UseCase;
  text: DataMessages;
  onSaved?: () => void;
}) => {
  const { node, answers, text } = props;
  const id = useId();
  const [rejecting, setRejecting] = useState(false);
  const [reason, setReason] = useState('');

  const reject = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!reason.trim()) return;
    if (!(await answers.confirm({ nodeId: node.id, decision: 'reject', reason: reason.trim() }))) {
      props.onSaved?.();
      setRejecting(false);
      setReason('');
    }
  };

  const approve = async () => {
    if (!(await answers.confirm({ nodeId: node.id, decision: 'approve' }))) props.onSaved?.();
  };

  if (rejecting) {
    return (
      <form className="experts-data__editor" onSubmit={(event) => void reject(event)}>
        <label className="experts-label" htmlFor={id}>
          {text.rejectReason}
        </label>
        <textarea
          id={id}
          className="experts-input"
          rows={3}
          maxLength={2000}
          value={reason}
          autoFocus
          onChange={(event) => setReason(event.target.value)}
        />
        <div className="experts-data__actions">
          <button type="submit" className="experts-button" disabled={answers.pending || !reason.trim()}>
            {text.sendRejection}
          </button>
          <button type="button" className="experts-link" onClick={() => setRejecting(false)}>
            {text.cancel}
          </button>
        </div>
      </form>
    );
  }
  return (
    <div className="experts-data__actions">
      <button
        type="button"
        className="experts-button"
        disabled={answers.pending}
        onClick={() => void approve()}
      >
        {text.approve}
      </button>
      <button
        type="button"
        className="experts-link"
        disabled={answers.pending}
        onClick={() => setRejecting(true)}
      >
        {text.reject}
      </button>
    </div>
  );
};
