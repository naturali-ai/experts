'use client';

import { useExperts } from '../hooks.js';
import { PageLayout } from './PageLayout.js';

export type ViewPageProps = {
  /** On the layout; unused by a view with `ownLayout`, which draws it. */
  className?: string;
};

/**
 * The page of the view the URL names (`page.kind === 'view'`): its `page`
 * with its params, under the view's title, or alone when the view has
 * `ownLayout`. Nothing on any other page.
 */
export const ViewPage = (props: ViewPageProps) => {
  const { page, views } = useExperts();
  const view = page.kind === 'view' ? views.find((item) => item.id === page.viewId) : undefined;
  if (page.kind !== 'view' || !view?.page) return null;
  const content = <view.page key={view.id} params={page.params} />;
  if (view.ownLayout) return content;
  return (
    <PageLayout className={props.className} title={view.title}>
      {content}
    </PageLayout>
  );
};
