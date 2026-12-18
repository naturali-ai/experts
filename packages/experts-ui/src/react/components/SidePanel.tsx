'use client';

import {
  useRef,
  useState,
  type KeyboardEvent,
  type PointerEvent,
} from 'react';
import { useExperts } from '../hooks.js';
import { CloseIcon, PlusIcon } from './icons.js';
import type { ShellMessages } from './messages.js';
import { useShellText } from './strings.js';

export type SidePanelProps = {
  messages?: Partial<ShellMessages>;
  className?: string;
};

const WIDTH_KEY = 'experts:side-panel-width';
const MIN_WIDTH = 280;
const STEP = 16;

const maxWidth = () => Math.max(MIN_WIDTH, Math.round(window.innerWidth * 0.7));
const clamp = (width: number) => Math.min(Math.max(Math.round(width), MIN_WIDTH), maxWidth());

const readWidth = (): number | null => {
  try {
    const stored = Number(window.localStorage.getItem(WIDTH_KEY));
    return stored > 0 ? clamp(stored) : null;
  } catch {
    return null;
  }
};

const keepWidth = (width: number) => {
  try {
    window.localStorage.setItem(WIDTH_KEY, String(width));
  } catch {
    // A browser that keeps nothing starts from the theme's width next time.
  }
};

/**
 * The column beside the chat page that shows one of the app's views in its
 * panel, with its parameters, or the list of views that have one. The person resizes it by dragging its edge, and the width is
 * kept in the browser. Renders nothing while closed.
 */
export const SidePanel = (props: SidePanelProps) => {
  const experts = useExperts();
  const text = useShellText(props.messages);
  const aside = useRef<HTMLElement>(null);
  // The side panel opens only on the client, so the kept width can be read at once.
  const [width, setWidth] = useState<number | null>(() =>
    typeof window === 'undefined' ? null : readWidth(),
  );
  const [resizing, setResizing] = useState(false);

  const { sidePanel } = experts;
  const views = experts.views.filter((view) => view.panel);
  if (!sidePanel || views.length === 0) return null;
  const view = views.find((item) => item.id === sidePanel.viewId) ?? null;

  const current = () => width ?? aside.current?.getBoundingClientRect().width ?? MIN_WIDTH;
  const resize = (next: number) => {
    const clamped = clamp(next);
    setWidth(clamped);
    return clamped;
  };

  const onPointerDown = (event: PointerEvent<HTMLDivElement>) => {
    event.preventDefault();
    const startX = event.clientX;
    const startWidth = current();
    let dragged = startWidth;
    setResizing(true);
    const move = (moved: globalThis.PointerEvent) => {
      dragged = resize(startWidth + startX - moved.clientX);
    };
    const stop = () => {
      setResizing(false);
      keepWidth(dragged);
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', stop);
      window.removeEventListener('pointercancel', stop);
    };
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', stop);
    window.addEventListener('pointercancel', stop);
  };

  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    if (event.key === 'ArrowLeft') keepWidth(resize(current() + STEP));
    else if (event.key === 'ArrowRight') keepWidth(resize(current() - STEP));
    else return;
    event.preventDefault();
  };

  const className = ['experts-side-panel', props.className].filter(Boolean).join(' ');
  const title = view ? view.title : text.panels;
  const Content = view?.panel;

  return (
    <aside
      ref={aside}
      className={className}
      aria-label={title}
      data-resizing={resizing || undefined}
      style={width ? { width } : undefined}
    >
      <div
        className="experts-side-panel__edge"
        role="separator"
        aria-orientation="vertical"
        aria-label={text.resizePanel}
        aria-valuenow={width ?? undefined}
        aria-valuemin={MIN_WIDTH}
        tabIndex={0}
        onPointerDown={onPointerDown}
        onKeyDown={onKeyDown}
      />
      <header className="experts-side-panel__bar">
        <h2 className="experts-side-panel__title">{title}</h2>
        {view ? (
          <button
            type="button"
            className="experts-icon-button"
            aria-label={text.openPanels}
            onClick={() => experts.openPanel()}
          >
            <PlusIcon />
          </button>
        ) : null}
        <button
          type="button"
          className="experts-icon-button"
          aria-label={text.closePanel}
          onClick={experts.closePanel}
        >
          <CloseIcon />
        </button>
      </header>
      <div className="experts-side-panel__body">
        {Content ? (
          <Content params={sidePanel.params} />
        ) : (
          <ul className="experts-side-panel__list">
            {views.map((item) => (
              <li key={item.id}>
                <button
                  type="button"
                  className="experts-nav-item"
                  onClick={() => experts.openPanel(item.id)}
                >
                  {item.icon}
                  {item.title}
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>
    </aside>
  );
};
