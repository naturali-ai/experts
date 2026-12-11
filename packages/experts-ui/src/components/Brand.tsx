'use client';

import type { ShellMessages } from './messages.js';
import { useShellText } from './strings.js';

/** The product's name in the display face; replace it to show a logo. */
export const Brand = (props: { messages?: Partial<ShellMessages>; className?: string }) => {
  const text = useShellText(props.messages);
  const className = ['experts-brand', props.className].filter(Boolean).join(' ');
  return <span className={className}>{text.brand}</span>;
};
