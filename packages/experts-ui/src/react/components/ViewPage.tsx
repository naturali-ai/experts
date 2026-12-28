'use client';

import type { ReactNode } from 'react';
import { useExperts } from '../hooks.js';
import { PageLayout } from './PageLayout.js';
import { ScreenBoundary, ViewFailed, viewKey } from './ScreenBoundary.js';

export type ViewPageProps = {
  /** On the layout; unused by a view with `ownLayout`, which draws it. */
  className?: string;
};

/**
 * The page of the view the URL names (`page.kind === 'view'`): its `page`
 * with its params, under the view's title, or alone when the view has
 * `ownLayout`. A page that throws shows a message and a way to try again, until
 * the URL names another view or other params. Nothing on any other page.
 */
export const ViewPage = (props: ViewPageProps) => {
  const { page, views } = useExperts();
  const view = page.kind === 'view' ? views.find((item) => item.id === page.viewId) : undefined;
  if (page.kind !== 'view' || !view?.page) return null;
  const layout = (content: ReactNode) => (
    <PageLayout className={props.className} title={view.title}>
      {content}
    </PageLayout>
  );
  const content = (
    <ScreenBoundary
      resetKey={viewKey(view.id, page.params)}
      fallback={(retry) => {
        const failed = <ViewFailed onRetry={retry} />;
        return view.ownLayout ? layout(failed) : failed;
      }}
    >
      <view.page key={view.id} params={page.params} />
    </ScreenBoundary>
  );
  return view.ownLayout ? content : layout(content);
};
