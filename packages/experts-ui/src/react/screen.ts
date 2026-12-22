'use client';

import { useCallback, useMemo, useState } from 'react';
import { fitsScreen, SCREEN_ATTACHED_MAX, type Screen, type ScreenView } from '../shared/screen.js';
import { parseViewParams, viewLabel, type CompiledView, type ViewParams } from './views.js';

/** A view a message carries, and the name the person sees for it. */
export type CarriedView = { viewId: string; params: ViewParams; label: string };

/**
 * How a view relates to the next message: the open one goes with it, an
 * attached one was added to it, a free one can be, and any other cannot.
 */
export type CarriedState = 'open' | 'attached' | 'free' | 'unavailable';

/** What the next message tells the Expert about the screen. */
export type ExpertsScreen = {
  /** The side panel's view, unless the person left it out. */
  open: CarriedView | null;
  /** Leaves the side panel's view out, until a view is opened again. */
  leaveOpenOut: () => void;
  /** The views the person added, without the open one. */
  attached: CarriedView[];
  attach: (id: string, params?: ViewParams, label?: string) => void;
  detach: (id: string, params?: ViewParams) => void;
  stateOf: (id: string, params?: ViewParams) => CarriedState;
  /** Hands the screen over to a message being sent; `restore` gives it back. */
  take: () => { screen: Screen; restore: () => void };
};

const keyOf = (view: { viewId: string; params: ViewParams }): string =>
  JSON.stringify([view.viewId, Object.entries(view.params).sort(([a], [b]) => (a < b ? -1 : 1))]);

const wireOf = (view: { viewId: string; params: ViewParams }): ScreenView => ({
  view: view.viewId,
  params: view.params,
});

export const useScreen = (args: {
  views: readonly CompiledView[];
  sidePanel: { viewId: string | null; params: ViewParams } | null;
}): ExpertsScreen => {
  const { views, sidePanel } = args;
  const [added, setAdded] = useState<CarriedView[]>([]);
  // The panel object left out: opening a view makes another one.
  const [leftOut, setLeftOut] = useState<typeof sidePanel>(null);

  const read = useCallback(
    (id: string, params: ViewParams = {}, label?: string): CarriedView | null => {
      const view = views.find((item) => item.id === id);
      const parsed = view ? parseViewParams(view, params) : null;
      if (!view || !parsed) return null;
      const carried = { viewId: id, params: parsed, label: label || viewLabel(view, parsed) };
      return fitsScreen(wireOf(carried)) ? carried : null;
    },
    [views],
  );

  const open = useMemo(
    () =>
      sidePanel?.viewId && sidePanel !== leftOut ? read(sidePanel.viewId, sidePanel.params) : null,
    [leftOut, read, sidePanel],
  );
  const attached = useMemo(() => {
    const openKey = open ? keyOf(open) : null;
    return added.filter((view) => keyOf(view) !== openKey);
  }, [added, open]);

  const leaveOpenOut = useCallback(() => setLeftOut(sidePanel), [sidePanel]);

  const attach = useCallback(
    (id: string, params?: ViewParams, label?: string) => {
      const view = read(id, params, label);
      if (!view) return;
      setAdded((current) =>
        current.length >= SCREEN_ATTACHED_MAX ||
        current.some((item) => keyOf(item) === keyOf(view))
          ? current
          : [...current, view],
      );
    },
    [read],
  );

  const detach = useCallback(
    (id: string, params?: ViewParams) => {
      const view = read(id, params);
      if (view) setAdded((current) => current.filter((item) => keyOf(item) !== keyOf(view)));
    },
    [read],
  );

  const stateOf = useCallback(
    (id: string, params?: ViewParams): CarriedState => {
      const view = read(id, params);
      if (!view) return 'unavailable';
      const key = keyOf(view);
      if (open && keyOf(open) === key) return 'open';
      if (added.some((item) => keyOf(item) === key)) return 'attached';
      return added.length >= SCREEN_ATTACHED_MAX ? 'unavailable' : 'free';
    },
    [added, open, read],
  );

  const take = useCallback(() => {
    setAdded([]);
    return {
      screen: { open: open ? wireOf(open) : null, attached: attached.map(wireOf) },
      restore: () =>
        setAdded((current) => {
          const kept = new Set(current.map(keyOf));
          return [...attached.filter((view) => !kept.has(keyOf(view))), ...current].slice(
            0,
            SCREEN_ATTACHED_MAX,
          );
        }),
    };
  }, [attached, open]);

  return useMemo(
    () => ({ open, leaveOpenOut, attached, attach, detach, stateOf, take }),
    [attach, attached, detach, leaveOpenOut, open, stateOf, take],
  );
};
