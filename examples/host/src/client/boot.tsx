import { ExpertsApp, type ExpertsView } from '@naturali/experts-ui/react';
import { Component, type ComponentType, type ReactNode } from 'react';
import { createRoot } from 'react-dom/client';
import app from 'expert-app:bundle';

/** A view that throws fails alone: the shell and the chat stay. */
class ViewBoundary extends Component<{ children: ReactNode }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() {
    return { failed: true };
  }
  render() {
    return this.state.failed ? <p role="alert">This page could not be shown.</p> : this.props.children;
  }
}

const contained = <P extends object>(View: ComponentType<P>): ComponentType<P> =>
  function ContainedView(props: P) {
    return (
      <ViewBoundary>
        <View {...props} />
      </ViewBoundary>
    );
  };

const views = app.views?.map(
  (view): ExpertsView => ({
    ...view,
    ...(view.page ? { page: contained(view.page) } : {}),
    ...(view.panel ? { panel: contained(view.panel) } : {}),
  }),
);

const root = document.getElementById('root');
if (root) {
  createRoot(root).render(
    <ExpertsApp
      {...app}
      views={views}
      basePath="/app/api/experts"
      paths={{
        chat: '/app',
        data: '/app/data',
        mcp: '/app/mcp',
        accounts: '/app/accounts',
        services: '/app/services',
        deleteAccount: '/app/delete-account',
      }}
    />,
  );
}
