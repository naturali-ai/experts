'use client';

import { useId, type ComponentProps, type ReactNode } from 'react';

export type TextFieldProps = Omit<ComponentProps<'input'>, 'children'> & {
  label: ReactNode;
  /** What to write, under the field. */
  hint?: ReactNode;
  /** Why what is written was refused; marks the field invalid while set. */
  error?: ReactNode;
};

/**
 * A text field with its label, a hint and an error, tied to it for assistive
 * technology. Any other prop, `ref` included, is the `<input>`'s.
 */
export const TextField = (props: TextFieldProps) => {
  const { label, hint, error, className, ...input } = props;
  const generated = useId();
  const id = input.id ?? generated;
  const describedBy = [
    input['aria-describedby'],
    hint ? `${id}-hint` : null,
    error ? `${id}-error` : null,
  ]
    .filter(Boolean)
    .join(' ');
  return (
    <div className={['experts-field', className].filter(Boolean).join(' ')}>
      <label className="experts-field__label" htmlFor={id}>
        {label}
      </label>
      <input
        {...input}
        id={id}
        className="experts-input"
        aria-invalid={error ? true : input['aria-invalid']}
        aria-describedby={describedBy || undefined}
      />
      {hint ? (
        <p id={`${id}-hint`} className="experts-field__hint">
          {hint}
        </p>
      ) : null}
      {error ? (
        <p id={`${id}-error`} className="experts-data__error" role="alert">
          {error}
        </p>
      ) : null}
    </div>
  );
};
