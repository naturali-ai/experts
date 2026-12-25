'use client';

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import { CloseIcon } from './icons.js';
import type { ShellMessages } from './messages.js';
import { useShellText } from './strings.js';

export type ToastOptions = {
  /** What happened, in a few words: "Saved". */
  message: ReactNode;
  /** One way to act on it, such as "Undo". */
  action?: { label: string; onSelect: () => void };
};

type Shown = ToastOptions & { id: number };

const DURATION = 5000;
const ACTION_DURATION = 10000;
const MOST = 3;

const ToastContext = createContext<((toast: ToastOptions) => void) | null>(null);

const Toast = (props: { toast: Shown; onDismiss: (id: number) => void; close: string }) => {
  const { toast, onDismiss } = props;
  const [hovered, setHovered] = useState(false);
  const [focused, setFocused] = useState(false);
  const held = hovered || focused;
  const duration = toast.action ? ACTION_DURATION : DURATION;
  useEffect(() => {
    if (held) return undefined;
    const timer = setTimeout(() => onDismiss(toast.id), duration);
    return () => clearTimeout(timer);
  }, [duration, held, onDismiss, toast.id]);

  return (
    <div
      className="experts-toast"
      onPointerEnter={() => setHovered(true)}
      onPointerLeave={() => setHovered(false)}
      onFocus={() => setFocused(true)}
      onBlur={() => setFocused(false)}
    >
      <span className="experts-toast__message">{toast.message}</span>
      {toast.action ? (
        <button
          type="button"
          className="experts-link"
          onClick={() => {
            onDismiss(toast.id);
            toast.action?.onSelect();
          }}
        >
          {toast.action.label}
        </button>
      ) : null}
      <button
        type="button"
        className="experts-icon-button"
        aria-label={props.close}
        onClick={() => onDismiss(toast.id)}
      >
        <CloseIcon />
      </button>
    </div>
  );
};

export type ToastProviderProps = {
  children?: ReactNode;
  messages?: Partial<ShellMessages>;
};

/** Shows what `useToast()` is given, over `children`; `<ExpertsApp/>` has one. */
export const ToastProvider = (props: ToastProviderProps) => {
  const text = useShellText(props.messages);
  const [toasts, setToasts] = useState<Shown[]>([]);
  const next = useRef(0);
  const show = useCallback((toast: ToastOptions) => {
    next.current += 1;
    const id = next.current;
    setToasts((shown) => [...shown, { ...toast, id }].slice(-MOST));
  }, []);
  const dismiss = useCallback(
    (id: number) => setToasts((shown) => shown.filter((toast) => toast.id !== id)),
    [],
  );
  return (
    <ToastContext.Provider value={show}>
      {props.children}
      {/* Always there: a live region announces only what is added to it. */}
      <div className="experts-toasts" role="status" aria-atomic="false">
        {toasts.map((toast) => (
          <Toast key={toast.id} toast={toast} onDismiss={dismiss} close={text.close} />
        ))}
      </div>
    </ToastContext.Provider>
  );
};

/**
 * A function that says, for a few seconds, that something is done. Never for
 * an error: it goes away, so show that beside what failed.
 */
export const useToast = (): ((toast: ToastOptions) => void) => {
  const show = useContext(ToastContext);
  if (!show) throw new Error('useToast: render this inside <ToastProvider> or <ExpertsApp/>.');
  return show;
};
