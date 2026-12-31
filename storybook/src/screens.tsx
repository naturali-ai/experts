import { useState } from 'react';
import {
  defineApp,
  PageLayout,
  PageLink,
  ResourceList,
  ResourceRow,
  useExperts,
  type ViewParams,
} from '@naturali/experts-ui/react';
import styles from './screens.module.css';

const NOTES: Record<string, string> = {
  welcome: 'Ask the Expert about anything on this page.',
  next: 'A note opens in the side panel too, beside the conversation.',
};

const Notes = () => {
  const { openPanel, selectSession } = useExperts();
  return (
    <ResourceList>
      {Object.keys(NOTES).map((id) => (
        <ResourceRow
          key={id}
          title={
            <PageLink view="note" params={{ id }}>
              {id}
            </PageLink>
          }
          actions={
            <button
              type="button"
              className="experts-link"
              onClick={() => {
                selectSession(null);
                openPanel('note', { id });
              }}
            >
              Open {id} beside the chat
            </button>
          }
        />
      ))}
    </ResourceList>
  );
};

const Note = ({ params }: { params: ViewParams }) => {
  const { auth } = useExperts();
  const [read, setRead] = useState(false);
  return (
    <article className={styles.note}>
      <p>{NOTES[params.id ?? '']}</p>
      <p>For {auth.actor?.email}</p>
      <button type="button" className="experts-button" onClick={() => setRead(!read)}>
        {read ? 'Read' : 'Mark as read'}
      </button>
    </article>
  );
};

const NotePage = ({ params }: { params: ViewParams }) => {
  const { viewHref, openView } = useExperts();
  return (
    <PageLayout
      title={params.id}
      breadcrumbs={[
        { label: 'Notes', href: viewHref('notes'), onSelect: () => openView('notes') },
        { label: params.id },
      ]}
    >
      <Note params={params} />
    </PageLayout>
  );
};

// Shows what a person sees when a screen fails: the rest of the app goes on.
const Broken = (): never => {
  throw new Error('This screen fails on purpose.');
};

/** What a project adds to the app: its own screens and texts, in one file. */
export default defineApp({
  messages: {
    en: { 'experts.chat.empty': 'Ask about your notes.' },
    'pt-BR': { 'experts.chat.empty': 'Pergunte sobre as suas notas.' },
  },
  views: [
    { id: 'notes', title: 'Notes', path: '/notes', page: Notes, nav: { main: { order: 1 } } },
    {
      id: 'note',
      title: 'Note',
      path: '/notes/:id',
      page: NotePage,
      panel: Note,
      ownLayout: true,
      parse: ({ id }) => (id && Object.hasOwn(NOTES, id) ? { id } : null),
    },
    {
      id: 'broken',
      title: 'Broken screen',
      path: '/broken',
      page: Broken,
      panel: Broken,
      nav: { main: { order: 2 } },
    },
  ],
});
