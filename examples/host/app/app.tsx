import { useExperts } from '@naturali/experts-ui/react';
import { defineApp, useTool } from '@naturali/expert-app';
import { useState } from 'react';
import classes from './note.module.css';

type Greeting = { greeting: string; actor_id: string };

const NotePage = () => {
  const { ask, auth } = useExperts();
  const greet = useTool<Greeting>('greet');
  const [name, setName] = useState('Ada');
  return (
    <div className={classes.note}>
      <p data-testid="actor">{auth.actor?.id}</p>
      <input aria-label="Name" value={name} onChange={(event) => setName(event.target.value)} />
      <button type="button" disabled={greet.pending} onClick={() => void greet.call({ name })}>
        Call the tool
      </button>
      {greet.data ? (
        <p className={classes.answer} data-testid="answer">
          {greet.data.greeting} ({greet.data.actor_id})
        </p>
      ) : null}
      {greet.error ? <p role="alert">{greet.error.code}</p> : null}
      <button type="button" onClick={() => ask('Say hello in one sentence.')}>
        Ask the Expert
      </button>
    </div>
  );
};

const BrokenPage = (): never => {
  throw new Error('A view that fails to render');
};

export default defineApp({
  locale: 'en',
  messages: { en: { 'experts.shell.brand': 'Hosted Expert' } },
  views: [
    { id: 'note', title: 'Note', path: '/app/note', page: NotePage, nav: { main: {} } },
    { id: 'broken', title: 'Broken', path: '/app/broken', page: BrokenPage, nav: { main: {} } },
  ],
});
