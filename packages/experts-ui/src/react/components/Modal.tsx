'use client';

import { useId, useLayoutEffect, useRef, type ReactNode } from 'react';
import { CloseIcon } from './icons.js';
import type { ShellMessages } from './messages.js';
import { useShellText } from './strings.js';

export type ModalProps = {
  open: boolean;
  /** The person asked to close it: Esc, the close button or a click outside. */
  onClose: () => void;
  title: ReactNode;
  /** One paragraph under the title. */
  description?: ReactNode;
  /** The buttons, at the end: the way out first, then the action. */
  actions?: ReactNode;
  children?: ReactNode;
  messages?: Partial<ShellMessages>;
  className?: string;
};

/**
 * A short task over the page, which stays where it is: a confirmation or a
 * form of a few fields. It holds the focus while open and gives it back on
 * closing; its content starts over each time it opens.
 */
export const Modal = (props: ModalProps) => (props.open ? <OpenModal {...props} /> : null);

const OpenModal = (props: ModalProps) => {
  const { onClose } = props;
  const text = useShellText(props.messages);
  const dialog = useRef<HTMLDialogElement>(null);
  const pressedOutside = useRef(false);
  const id = useId();

  useLayoutEffect(() => {
    const element = dialog.current;
    element?.showModal();
    // Closing gives the focus back, but only while the element is still in the
    // page: a layout effect cleans up before React removes it.
    return () => element?.close();
  }, []);

  const className = ['experts-modal', props.className].filter(Boolean).join(' ');
  return (
    <dialog
      ref={dialog}
      className={className}
      aria-labelledby={`${id}-title`}
      aria-describedby={props.description ? `${id}-description` : undefined}
      onCancel={(event) => {
        // `cancel` of something inside, such as a file input, bubbles here.
        if (event.target !== event.currentTarget) return;
        event.preventDefault();
        onClose();
      }}
      onClose={(event) => {
        // A browser may close it without asking, as on Esc pressed twice: only
        // `open` decides, so it shows again until the app says otherwise.
        const element = event.currentTarget;
        if (event.target !== element || element.open || !element.isConnected) return;
        element.showModal();
        onClose();
      }}
      onPointerDown={(event) => {
        pressedOutside.current = event.target === event.currentTarget;
      }}
      onClick={(event) => {
        // The content fills the dialog, so its own box is hit only outside.
        if (event.target === event.currentTarget && pressedOutside.current) onClose();
      }}
    >
      <div className="experts-modal__content">
        <h2 id={`${id}-title`} className="experts-modal__title">
          {props.title}
        </h2>
        {props.description ? (
          <p id={`${id}-description`} className="experts-modal__description">
            {props.description}
          </p>
        ) : null}
        {props.children}
        {props.actions ? <div className="experts-modal__actions">{props.actions}</div> : null}
        {/* Last, so the content's first control gets the focus on opening. */}
        <button
          type="button"
          className="experts-icon-button experts-modal__close"
          aria-label={text.close}
          onClick={onClose}
        >
          <CloseIcon />
        </button>
      </div>
    </dialog>
  );
};
