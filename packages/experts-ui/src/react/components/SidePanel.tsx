'use client';

import {
  useEffect,
  useRef,
  useState,
  type KeyboardEvent,
  type MouseEvent,
  type PointerEvent,
} from 'react';
import { useExperts } from '../hooks.js';
import { isListed } from '../views.js';
import { CloseIcon, ExpandIcon, PlusIcon } from './icons.js';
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
 * panel, with its parameters, or the list of views whose panel opens without
 * any. The person resizes it by dragging its edge, and the width is kept in the
 * browser. A view that also has a page gets a link to it. Focus moves into the
 * panel when it opens or shows another view, and back to where it was when it
 * closes. Renders nothing while closed.
 */
export const SidePanel = (props: SidePanelProps) => {
  const { sidePanel, views } = useExperts();
  if (!sidePanel || !views.some((view) => view.panel)) return null;
  return <OpenSidePanel {...props} />;
};

// A plain left click, which the app handles; any other click is the browser's.
const plainClick = (event: MouseEvent) =>
  !event.defaultPrevented &&
  event.button === 0 &&
  !event.metaKey &&
  !event.ctrlKey &&
  !event.shiftKey &&
  !event.altKey;

// Mounted only while the side panel is open, so its first render sees the
// element that had focus before it opened.
const OpenSidePanel = (props: SidePanelProps) => {
  const experts = useExperts();
  const text = useShellText(props.messages);
  const aside = useRef<HTMLElement>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const [opener] = useState(() =>
    typeof document === 'undefined' ? null : document.activeElement,
  );
  // The side panel opens only on the client, so the kept width can be read at once.
  const [width, setWidth] = useState<number | null>(() =>
    typeof window === 'undefined' ? null : readWidth(),
  );
  const [resizing, setResizing] = useState(false);
  const sidePanel = experts.sidePanel;

  // Each opening, of the list or of a view, takes focus to its heading.
  useEffect(() => {
    heading.current?.focus({ preventScroll: true });
  }, [sidePanel]);

  // On closing, focus left in the panel goes back to the element it came from,
  // if that is still there; focus the person moved elsewhere stays.
  useEffect(() => {
    const panel = aside.current;
    return () => {
      const active = document.activeElement;
      const lost = !active || active === document.body || (panel?.contains(active) ?? false);
      if (lost && opener instanceof HTMLElement && opener.isConnected) {
        opener.focus({ preventScroll: true });
      }
    };
  }, [opener]);

  if (!sidePanel) return null;
  const listed = experts.views.filter(isListed);
  const view = experts.views.find((item) => item.panel && item.id === sidePanel.viewId) ?? null;
  const page = view ? experts.viewHref(view.id, sidePanel.params) : null;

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
        <h2 ref={heading} className="experts-side-panel__title" tabIndex={-1}>
          {title}
        </h2>
        {view && page ? (
          <a
            href={page}
            className="experts-icon-button"
            aria-label={text.openFullPage}
            title={text.openFullPage}
            onClick={(event) => {
              if (!plainClick(event)) return;
              event.preventDefault();
              // The page replaces the panel: the same view is not shown twice.
              experts.closePanel();
              experts.openView(view.id, sidePanel.params);
            }}
          >
            <ExpandIcon />
          </a>
        ) : null}
        {view && listed.length ? (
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
            {listed.map((item) => (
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
