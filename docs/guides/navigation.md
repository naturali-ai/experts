# Navigation

Where each page of your app goes. How each element works is in
[The layout and its slots](layout.md). The numbers here are starting points,
not limits the library checks.

## Choose by what changes

| What changes for the person                     | Use                                      |
| ----------------------------------------------- | ---------------------------------------- |
| The area of the app, with pages of its own      | [Another sidebar](#another-sidebar)      |
| The subject, in the same area                   | [An item of the sidebar](#the-main-sidebar) |
| The angle on the same subject                   | [Tabs](#tabs)                            |
| Nothing: they look something up beside the chat | [The side panel](#the-side-panel)        |
| The depth: one item of a list                   | [A detail page](#detail-pages)           |
| Nothing: they finish a short task and go on     | [A modal](#a-modal)                      |

## The main sidebar

The conversations are its center: links to views take up to half of its
height, and scroll past that.

- **Put in it** what the person uses often, whatever they are doing: up to
  about 5 links.
- **Settings and administration** are one item, which opens a sidebar of their
  own.
- **The person's own preferences** go in the [account
  menu](layout.md#accountmenu), not here.

## Another sidebar

- **Use one** for an area with about 4 pages or more, or whose pages all belong
  to one resource, such as `/projects/:project`. For fewer, one page with tabs
  is enough.
- **Name the area** in `title`, and put the switch between its resources in
  `header`.
- **Keep it one level deep.** "Back to main app" always goes to the main
  sidebar, so a sidebar opened from another has no way back to it.

## Sections

- **Group** from about 7 links on, with at least 2 in each section. Below that,
  a flat list is faster to read.
- **Leave out of the sections**, at the top, the page the person opens most,
  such as the area's home.
- **Name a section** with the person's words for its subject ("People"), not
  with how the app is built.
- **Order** by use, most used first.

## Tabs

- **Use them** for 2 to 5 angles on one subject, such as a project's settings:
  "General", "Members", "Billing".
- **Don't repeat** in tabs what the sidebar links to: a page is reached by one
  or the other.
- **Keep the tab in the URL**, so it can be linked to and survives a reload. In
  a view's page, make it an optional param:

```tsx
const TABS = [
  { id: 'general', label: 'General' },
  { id: 'members', label: 'Members' },
];

const Settings = ({ params }: { params: ViewParams }) => {
  const { openView } = useExperts();
  const tab = params.tab ?? 'general';
  return (
    <>
      <PageTabs
        tabs={TABS}
        selected={tab}
        onSelect={(id) => openView('settings', { ...params, tab: id })}
        label="Settings"
        idPrefix="settings"
        panelId="settings-panel"
      />
      <div id="settings-panel" role="tabpanel" aria-labelledby={`settings-${tab}`}>
        {tab === 'members' ? <Members /> : <General />}
      </div>
    </>
  );
};

const settings: ExpertsView = {
  id: 'settings',
  title: 'Settings',
  path: '/projects/:project/settings',
  page: Settings,
  nav: { project: {} },
  parse: ({ project, tab }) =>
    project ? { project, ...(TABS.some((item) => item.id === tab) ? { tab: tab! } : {}) } : null,
};
```

## The side panel

- **Use it** for what the person reads without leaving the conversation, such
  as what the Expert's answer points to.
- **Give the view a `page` too** when it is worth a link or the full width: the
  panel then offers "Open full page".

## Detail pages

A page for one item of a list, such as `/projects/:project/runs/:run`.

- **Leave it out of `nav`** and set its `sidebar`: the sidebar stays, and marks
  the list it came from.
- **Nest its path** under the list's, which is how the list is found.
- **Title it with the item's name**, not the kind of page: set `ownLayout` and
  draw the [`<PageLayout/>`](layout.md#a-page-of-your-own) in the page.
- **Lead back to the list** with breadcrumbs, which also show on narrow
  screens, where the sidebar is closed.

```tsx
const Run = ({ params }: { params: ViewParams }) => {
  const { openView, viewHref } = useExperts();
  const run = useRun(params.run); // yours; null while it loads
  const list = { project: params.project! };
  return (
    <PageLayout
      title={run?.name}
      breadcrumbs={[
        { label: 'Runs', href: viewHref('runs', list), onSelect: () => openView('runs', list) },
        { label: run?.name ?? '…' },
      ]}
    >
      {run ? <RunFacts run={run} /> : null}
    </PageLayout>
  );
};

const run: ExpertsView = {
  id: 'run',
  title: 'Run',
  path: '/projects/:project/runs/:run',
  page: Run,
  ownLayout: true,
  sidebar: 'project',
};
```

## Empty pages

A blank list doesn't say whether it failed, is loading or has nothing. Put an
`<EmptyState/>` in its place, by why it is empty:

| Why                          | Title                      | `action`                       |
| ---------------------------- | -------------------------- | ------------------------------ |
| Nothing was ever there       | "No runs yet"              | The step that makes the first  |
| A search or filter hides all | "Nothing matches 'leave'"  | Clear it                       |
| Everything is done           | "Nothing to approve"       | None: it is good news          |

- **Say in `description`** what shows there and what makes it show.
- **Offer the Expert** as the first step when it can take it: `ask(message)`
  opens a conversation that starts with `message`. Name the resource in it: the
  Expert does not see the page.
- **Never** for a list that is loading or could not be read: say that it is
  loading, or what failed with a way to try again.

```tsx
const Runs = ({ params }: { params: ViewParams }) => {
  const { ask } = useExperts();
  const { runs, status, retry } = useRuns(params.project); // yours
  if (status === 'loading') return <p aria-busy="true">Loading…</p>;
  if (status === 'failed') {
    return (
      <p role="alert">
        The runs could not be read.{' '}
        <button type="button" className="experts-link" onClick={retry}>
          Try again
        </button>
      </p>
    );
  }
  if (runs.length === 0) {
    return (
      <EmptyState
        title="No runs yet"
        description="Each analysis the Expert makes of this project shows here."
        action={
          <button
            type="button"
            className="experts-button"
            onClick={() => ask(`Run an analysis of project ${params.project}.`)}
          >
            Run an analysis
          </button>
        }
      />
    );
  }
  return <RunList runs={runs} />;
};
```

## Actions

| The action                              | Use                                                  |
| --------------------------------------- | ---------------------------------------------------- |
| The page's main one                     | A button in the page's `actions`                     |
| Secondary, on one thing                 | [An action menu](#an-action-menu)                    |
| Needs a confirmation or a few fields    | [A modal](#a-modal)                                  |
| Is done                                 | [A toast](#a-toast)                                  |
| Failed                                  | A message beside what failed, until it is fixed      |
| Is rare and deletes everything          | A page that asks to confirm, like "Delete account"   |

### An action menu

- **Use it** for what the person does now and then to a row, a card or a page:
  rename, duplicate, delete. An action they use all the time is a button.
- **Say what it acts on** in `label`: "Actions for Run 42".
- **Put last** the action that deletes, with `danger`.

### A modal

- **Use it** to confirm an action, or for a form of up to about 3 fields.
- **Don't use it** for content worth a link, for steps in order, or over
  another modal: give those a page.
- **Name the action on its button**, "Delete run", not "OK", and put the way out
  first in `actions`: the first control gets the focus.
- **Keep it open when the action fails**, with the message inside.

### A toast

- **Use it** to say that something is done, once the modal is closed: a toast
  shows under an open modal.
- **Prefer "Undo" to a confirmation** when the action can be undone.
- **Never** for an error, or for what the person must read: it goes away.

```tsx
const RunActions = ({ run }: { run: Run }) => {
  const toast = useToast();
  const [confirming, setConfirming] = useState(false);
  const [failed, setFailed] = useState(false);
  const close = () => {
    setConfirming(false);
    setFailed(false);
  };
  const remove = async () => {
    if (!(await deleteRun(run.id))) return setFailed(true);
    close();
    toast({ message: `${run.name} deleted` });
  };
  return (
    <>
      <ActionMenu
        label={`Actions for ${run.name}`}
        items={[
          { id: 'delete', label: 'Delete', danger: true, onSelect: () => setConfirming(true) },
        ]}
      />
      <Modal
        open={confirming}
        onClose={close}
        title={`Delete ${run.name}?`}
        description="Its results are deleted too."
        actions={
          <>
            <button type="button" className="experts-link" onClick={close}>
              Cancel
            </button>
            <button
              type="button"
              className="experts-button experts-button--danger"
              onClick={() => void remove()}
            >
              Delete run
            </button>
          </>
        }
      >
        {failed ? (
          <p className="experts-data__error" role="alert">
            The run was not deleted. Try again.
          </p>
        ) : null}
      </Modal>
    </>
  );
};
```
