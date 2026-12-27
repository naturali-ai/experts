'use client';

import { createContext, useContext, type MouseEvent } from 'react';
import { usePackagesWhen } from '../creditPackages.js';
import { useOptionalExperts } from '../hooks.js';
import { plainClick } from './plainClick.js';

/** Whether the app around a part has the library's Credits page. */
export const CreditsPageContext = createContext(false);

export type BuyCreditsLink = {
  href: string;
  'aria-current'?: 'page';
  onClick?: (event: MouseEvent) => void;
};

/**
 * Where "Buy credits" goes: the part's own `url`, else the app's
 * `buyCreditsUrl`, else the Credits page when the project sells packages;
 * `null` is no link. `wanted` is whether the part shows one now.
 */
export const useBuyCredits = (args: { url?: string; wanted: boolean }): BuyCreditsLink | null => {
  const experts = useOptionalExperts();
  const hasPage = useContext(CreditsPageContext);
  const url = args.url ?? experts?.buyCreditsUrl ?? null;
  const { packages } = usePackagesWhen(args.wanted && !url && hasPage);
  if (!args.wanted) return null;
  if (url) return { href: url };
  if (!experts || !hasPage || !packages.length) return null;
  return {
    href: experts.paths.credits,
    'aria-current': experts.page.kind === 'credits' ? 'page' : undefined,
    onClick: (event) => {
      if (!plainClick(event)) return;
      event.preventDefault();
      experts.openCredits();
    },
  };
};
