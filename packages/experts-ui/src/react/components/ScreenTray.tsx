'use client';

import type { MouseEventHandler } from 'react';
import { useOptionalExperts } from '../hooks.js';
import type { CarriedView } from '../screen.js';
import { CloseIcon } from './icons.js';
import { useChatPartText } from './strings.js';

const Carried = (props: { view: CarriedView; open?: boolean; onRemove: MouseEventHandler }) => {
  const experts = useOptionalExperts();
  const text = useChatPartText();
  const icon = experts?.views.find((view) => view.id === props.view.viewId)?.icon;
  return (
    <li className="experts-view-chip" data-open={props.open || undefined}>
      <span className="experts-view-link" title={props.open ? text.viewOpen : undefined}>
        {icon ? (
          <span className="experts-view-link__icon" aria-hidden="true">
            {icon}
          </span>
        ) : null}
        <span className="experts-view-link__title">{props.view.label}</span>
      </span>
      <button
        type="button"
        className="experts-view-chip__action"
        aria-label={text.detachView(props.view.label)}
        onClick={props.onRemove}
      >
        <CloseIcon />
      </button>
    </li>
  );
};

/**
 * What the next message tells the Expert about the screen, above the
 * composer: the open view and the views added, each with a button taking it
 * out. Nothing when the message carries none.
 */
export const ScreenTray = () => {
  const screen = useOptionalExperts()?.screen;
  const text = useChatPartText();
  if (!screen || (!screen.open && !screen.attached.length)) return null;
  return (
    <ul className="experts-screen-tray" aria-label={text.screen}>
      {screen.open ? <Carried view={screen.open} open onRemove={screen.leaveOpenOut} /> : null}
      {screen.attached.map((view) => (
        <Carried
          key={JSON.stringify([view.viewId, view.params])}
          view={view}
          onRemove={() => screen.detach(view.viewId, view.params)}
        />
      ))}
    </ul>
  );
};
