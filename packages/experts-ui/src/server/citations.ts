import type { MessageCitation } from '../shared/citations.js';
import { isRecord } from './definitions.js';
import type { ChatMessage, StoredMessage } from './chat.js';
import type { Outcome } from './sdk.js';

/** What a citation quotes: a document of the project's knowledge, or an attached file. */
export type CitedSource = { kind: 'document' | 'file'; id: string };

export type StoredCitation = Omit<MessageCitation, 'source_name'> & { source: CitedSource };

const numberOf = (value: unknown): number | null => (typeof value === 'number' ? value : null);

const readSource = (item: Record<string, unknown>): CitedSource | null => {
  if (typeof item.document_id === 'string') return { kind: 'document', id: item.document_id };
  return typeof item.file_id === 'string' ? { kind: 'file', id: item.file_id } : null;
};

/** A message's citations; an entry that does not read is left out. */
export const readCitations = (value: unknown): StoredCitation[] => {
  if (!Array.isArray(value)) return [];
  return value.flatMap((item: unknown): StoredCitation[] => {
    if (!isRecord(item) || !isRecord(item.answer_span)) return [];
    const { start, end } = item.answer_span;
    const source = readSource(item);
    if (typeof start !== 'number' || typeof end !== 'number' || !source) return [];
    if (typeof item.quoted_text !== 'string') return [];
    return [
      {
        start,
        end,
        quote: item.quoted_text,
        page: numberOf(item.page),
        page_end: numberOf(item.page_end),
        source,
      },
    ];
  });
};

const NAMES_MAX = 500;

/**
 * Names the sources a conversation cites. Read with the project key, as an
 * actor reads no document; a source that does not read stays unnamed.
 */
export const createCitationNames = (args: {
  nameOf: (source: CitedSource) => Promise<Outcome<{ name: string | null }>>;
}) => {
  const names = new Map<string, string>();

  const read = async (source: CitedSource) => {
    const found = await args.nameOf(source);
    if (!found.ok) {
      console.error(
        `experts-ui: the cited ${source.kind} ${source.id} could not be read (${found.refusal.status} ${found.refusal.code})`,
      );
      return;
    }
    if (!found.value.name) return;
    if (names.size >= NAMES_MAX) names.clear();
    names.set(source.id, found.value.name);
  };

  return async (messages: StoredMessage[]): Promise<ChatMessage[]> => {
    const missing = new Map<string, CitedSource>();
    for (const { citations } of messages) {
      for (const { source } of citations) {
        if (!names.has(source.id)) missing.set(source.id, source);
      }
    }
    await Promise.all([...missing.values()].map(read));
    return messages.map(({ citations, ...message }) =>
      citations.length
        ? {
            ...message,
            citations: citations.map(({ source, ...citation }) => ({
              ...citation,
              source_name: names.get(source.id) ?? null,
            })),
          }
        : message,
    );
  };
};
