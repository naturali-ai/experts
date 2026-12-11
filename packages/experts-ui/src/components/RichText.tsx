/** Message text with its `**bold**` runs as `<strong>`; nothing else is parsed. */
export const RichText = (props: { text: string }) => (
  <>
    {props.text
      .split(/\*\*(.+?)\*\*/g)
      .map((part, index) => (index % 2 ? <strong key={index}>{part}</strong> : part))}
  </>
);
