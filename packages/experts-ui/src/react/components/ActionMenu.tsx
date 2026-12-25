'use client';

import {
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
  useState,
  type KeyboardEvent,
  type ReactNode,
} from 'react';
import { MoreIcon } from './icons.js';

/** One action of an `<ActionMenu/>`. */
export type ActionMenuItem = {
  /** Unique in the menu. */
  id: string;
  label: ReactNode;
  icon?: ReactNode;
  /** Runs once the menu is closed and focus is back on its button. */
  onSelect: () => void;
  /** Deletes or can't be undone. */
  danger?: boolean;
  disabled?: boolean;
};

export type ActionMenuProps = {
  /** Names the button and the menu for assistive technology, with what they act on. */
  label: string;
  items: ActionMenuItem[];
  className?: string;
};

const GAP = 4;
const EDGE = 8;

const target = (key: string, index: number, last: number): number | null => {
  if (key === 'ArrowDown') return index === last ? 0 : index + 1;
  if (key === 'ArrowUp') return index <= 0 ? last : index - 1;
  if (key === 'Home') return 0;
  if (key === 'End') return last;
  return null;
};

/**
 * A "⋯" button with the secondary actions on one thing, such as a row of a
 * list. The arrow keys, Home and End move between them and Esc closes. Draws
 * nothing without items.
 */
export const ActionMenu = (props: ActionMenuProps) => {
  const id = useId();
  const trigger = useRef<HTMLButtonElement>(null);
  const menu = useRef<HTMLDivElement>(null);
  const [open, setOpen] = useState<'first' | 'last' | null>(null);

  // Fixed, so a scrolling list does not cut it; under the button, or over it
  // where it does not fit.
  useLayoutEffect(() => {
    const element = menu.current;
    if (!open || !element || !trigger.current) return;
    const button = trigger.current.getBoundingClientRect();
    const { width, height } = element.getBoundingClientRect();
    const below = button.bottom + GAP;
    const top = below + height > window.innerHeight - EDGE ? button.top - GAP - height : below;
    const left = Math.min(button.right - width, window.innerWidth - EDGE - width);
    element.style.top = `${Math.max(EDGE, top)}px`;
    element.style.left = `${Math.max(EDGE, left)}px`;
    const items = element.querySelectorAll<HTMLButtonElement>('button:not(:disabled)');
    items[open === 'first' ? 0 : items.length - 1]?.focus({ preventScroll: true });
  }, [open]);

  useEffect(() => {
    if (!open) return undefined;
    const close = () => setOpen(null);
    const outside = (event: Event) => {
      const { target: at } = event;
      if (at instanceof Node && (menu.current?.contains(at) || trigger.current?.contains(at))) return;
      close();
    };
    document.addEventListener('pointerdown', outside);
    window.addEventListener('scroll', outside, true);
    window.addEventListener('resize', close);
    return () => {
      document.removeEventListener('pointerdown', outside);
      window.removeEventListener('scroll', outside, true);
      window.removeEventListener('resize', close);
    };
  }, [open]);

  if (!props.items.length) return null;

  const leave = () => {
    trigger.current?.focus({ preventScroll: true });
    setOpen(null);
  };

  const onMenuKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    if (event.key === 'Escape') {
      // Prevented, it closes the menu and not a modal around it.
      event.preventDefault();
      event.stopPropagation();
      leave();
      return;
    }
    if (event.key === 'Tab') {
      // From the button, Tab goes on to what follows it.
      leave();
      return;
    }
    const items = [
      ...event.currentTarget.querySelectorAll<HTMLButtonElement>('button:not(:disabled)'),
    ];
    const index = items.findIndex((item) => item === document.activeElement);
    const next = target(event.key, index, items.length - 1);
    if (next === null) return;
    event.preventDefault();
    items[next]?.focus({ preventScroll: true });
  };

  const className = ['experts-action-menu', props.className].filter(Boolean).join(' ');
  return (
    <span className={className}>
      <button
        ref={trigger}
        type="button"
        className="experts-icon-button"
        aria-label={props.label}
        aria-haspopup="menu"
        aria-expanded={open !== null}
        aria-controls={open ? id : undefined}
        onClick={() => setOpen(open ? null : 'first')}
        onKeyDown={(event) => {
          if (event.key !== 'ArrowDown' && event.key !== 'ArrowUp') return;
          event.preventDefault();
          setOpen(event.key === 'ArrowDown' ? 'first' : 'last');
        }}
      >
        <MoreIcon />
      </button>
      {open ? (
        <div
          ref={menu}
          id={id}
          role="menu"
          tabIndex={-1}
          aria-label={props.label}
          className="experts-menu experts-menu--floating"
          onKeyDown={onMenuKeyDown}
        >
          {props.items.map((item) => (
            <button
              key={item.id}
              type="button"
              role="menuitem"
              tabIndex={-1}
              className={`experts-menu__item${item.danger ? ' experts-menu__item--danger' : ''}`}
              disabled={item.disabled}
              onClick={() => {
                leave();
                item.onSelect();
              }}
            >
              {item.icon ? (
                <span className="experts-nav-item__icon" aria-hidden="true">
                  {item.icon}
                </span>
              ) : null}
              {item.label}
            </button>
          ))}
        </div>
      ) : null}
    </span>
  );
};
