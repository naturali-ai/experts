/** A statement of an answer naturali found quoted in a source, as the history route answers it. */
export type MessageCitation = {
  /** The cited statement in the message's `content`, in code points. */
  start: number;
  end: number;
  /** The source's own words. */
  quote: string;
  /** The source's title or file name; `null` when it does not read. */
  source_name: string | null;
  /** The passage's pages; `null` for a source without pages. */
  page: number | null;
  page_end: number | null;
};
