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

## Actions

- **A short action** stays in its page, in a [section](layout.md#a-page-of-your-own)
  of it.
- **A rare action that can't be undone** gets a page that asks to confirm, like
  "Delete account".
- **Say what failed** beside what failed, and leave it there until it is fixed.
