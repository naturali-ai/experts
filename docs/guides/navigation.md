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
- **Keep it one level deep**, unless one resource lives inside another.

### A sidebar under another

A project of an organization has pages of its own, and enough of them for a
sidebar. Set its `back` to the page the person came from in the organization's
sidebar, so each step back goes up one level:

- **Two levels under main at most.** Deeper than that, use tabs or a detail
  page.
- **Name in `back` where it goes**: "Back to the organization", not "Back".
- **Nest the paths** the same way, so the link back has the params it needs.

```tsx
const sidebars: ExpertsSidebar[] = [
  { id: 'org', title: 'Organization', header: OrgSwitcher },
  {
    id: 'project',
    title: 'Project',
    header: ProjectSwitcher,
    back: { view: 'org-projects', title: 'Back to the organization' },
  },
];

const views: ExpertsView[] = [
  {
    id: 'org-projects',
    title: 'Projects',
    path: '/orgs/:org/projects',
    page: Projects,
    nav: { org: {} },
  },
  {
    id: 'project-members',
    title: 'Members',
    path: '/orgs/:org/projects/:project/members',
    page: Members,
    nav: { project: {} },
  },
];
```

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
- **Show what is known of it** with `<Facts/>`, a name and its value per row.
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

## Lists

Draw a page of things of one kind with `<ResourceList/>`: it shows the rows,
and what goes in their place while they load, when they could not be read and
when there are none ([each state](https://naturali.ai/experts/storybook/?path=/docs/building-blocks-resourcelist--docs)).

- **Link the name** to the item's page with `<PageLink/>`: it opens in a new tab
  too, which a button doesn't.
- **Put the state beside the name** with a `<StatusBadge/>`, in words: the color
  only repeats them.
- **Give `more`** while there is another page of rows.

```tsx
const Runs = ({ params }: { params: ViewParams }) => {
  const { runs, status, retry, next } = useRuns(params.project); // yours
  return (
    <ResourceList
      status={status}
      error="The runs could not be read."
      onRetry={retry}
      empty={<EmptyState title="No runs yet" />}
      more={next ? { onLoad: next.load, pending: next.pending, failed: next.failed } : undefined}
    >
      {runs.map((run) => (
        <ResourceRow
          key={run.id}
          title={
            <PageLink view="run" params={{ project: params.project!, run: run.id }}>
              {run.name}
            </PageLink>
          }
          status={run.failed ? <StatusBadge tone="danger">Failed</StatusBadge> : null}
          description={run.startedAt}
          actions={<RunActions run={run} />}
        />
      ))}
    </ResourceList>
  );
};
```

`RunActions` is in [Actions](#a-toast).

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
const NoRuns = ({ project }: { project: string }) => {
  const { ask } = useExperts();
  return (
    <EmptyState
      title="No runs yet"
      description="Each analysis the Expert makes of this project shows here."
      action={
        <button
          type="button"
          className="experts-button"
          onClick={() => ask(`Run an analysis of project ${project}.`)}
        >
          Run an analysis
        </button>
      }
    />
  );
};
```

## Actions

See [an action menu](https://naturali.ai/experts/storybook/?path=/docs/building-blocks-actionmenu--docs),
[a modal](https://naturali.ai/experts/storybook/?path=/docs/building-blocks-modal--docs),
[a text field](https://naturali.ai/experts/storybook/?path=/docs/building-blocks-textfield--docs) and
[a toast](https://naturali.ai/experts/storybook/?path=/docs/building-blocks-toast--docs) in the Storybook.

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

### A form

- **Use `<TextField/>`** for each field: it ties the label, the hint and the
  error to the input.
- **Say what to write** in `hint`, not in the placeholder, which goes away.
- **Put in `error`** what is wrong with that field; a failure of the whole form
  goes beside its button.

```tsx
<TextField
  label="Name"
  hint="Lowercase letters, numbers and hyphens."
  error={taken ? 'Another run has this name.' : null}
  value={name}
  onChange={(event) => setName(event.target.value)}
/>
```

### A value to copy

- **Use `<CopyField/>`** for what the person takes somewhere else: an address, a
  code, a command.
- **Set `multiline`** when they should read it whole before using it, such as a
  command to run.
- **Say in `hint`** what to know first: how long it works, who may see it.

```tsx
<CopyField
  label="Run this on the machine"
  value={command}
  hint="It works once, for 30 minutes. Do not share it."
  multiline
/>
```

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
