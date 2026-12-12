'use client';

import { useExperts } from '../react/index.js';
import { DataIcon } from './icons.js';
import type { DataMessages } from './messages.js';
import { useDataText } from './strings.js';

export type DataLinkProps = {
  messages?: Partial<DataMessages>;
  className?: string;
};

/** Opens the person's data in the Expert's playbooks. */
export const DataLink = (props: DataLinkProps) => {
  const experts = useExperts();
  const text = useDataText(props.messages);
  const className = ['experts-actions', props.className].filter(Boolean).join(' ');
  return (
    <div className={className}>
      <button
        type="button"
        className="experts-nav-item"
        aria-current={experts.page.kind === 'data' ? 'page' : undefined}
        onClick={() => experts.openData()}
      >
        <DataIcon />
        {text.title}
      </button>
    </div>
  );
};
