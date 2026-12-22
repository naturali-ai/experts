import type { Nodes, PhrasingContent, Root, Text } from 'mdast';
import type { MessageCitation } from '../../shared/citations.js';

/** A citation's statement in UTF-16 units, the parser's offsets. */
type Span = { start: number; end: number; index: number };

type Leaf = { node: Nodes; from: number; to: number };

// A citation counts code points; the parser counts UTF-16 units.
const toSpans = (text: string, citations: readonly MessageCitation[]): Span[] => {
  const units = [0];
  for (const point of text) units.push(units.at(-1)! + point.length);
  return citations.flatMap(({ start, end }, index) => {
    const from = units[start];
    const to = units[end];
    return from === undefined || to === undefined || from >= to ? [] : [{ start: from, end: to, index }];
  });
};

// A link is one leaf: a button cannot sit inside it.
const isLeaf = (node: Nodes) =>
  !('children' in node) || node.type === 'link' || node.type === 'linkReference';

const leavesOf = (node: Nodes, leaves: Leaf[] = []): Leaf[] => {
  if (isLeaf(node)) {
    const from = node.position?.start.offset;
    const to = node.position?.end.offset;
    if (from !== undefined && to !== undefined) leaves.push({ node, from, to });
  } else if ('children' in node) {
    for (const child of node.children) leavesOf(child, leaves);
  }
  return leaves;
};

// `data.hName` picks the element these render as: `mark`, and `cite` for the
// button that shows the source.
const markOf = (value: string): PhrasingContent => ({
  type: 'emphasis',
  data: { hName: 'mark' },
  children: [{ type: 'text', value }],
});

const refOf = (index: number): PhrasingContent => ({
  type: 'emphasis',
  data: { hName: 'cite', hProperties: { dataCitation: String(index) } },
  children: [],
});

// The text cut at every span's edge, each cited piece marked and each
// reference in `ending` after the piece its statement ends with.
const cut = (leaf: Leaf & { node: Text }, spans: Span[], ending: Span[]): PhrasingContent[] => {
  const { node, from, to } = leaf;
  const covered = (start: number, end: number) =>
    spans.some((span) => span.start <= start && end <= span.end);
  // An escape or entity makes the source longer than the text, so no edge
  // inside it can be placed: it is marked whole or not at all.
  if (to - from !== node.value.length) {
    return [
      covered(from, to) ? markOf(node.value) : node,
      ...ending.map((span) => refOf(span.index)),
    ];
  }
  const edges = new Set([from, to]);
  for (const span of spans) {
    for (const edge of [span.start, span.end]) if (edge > from && edge < to) edges.add(edge);
  }
  const cuts = [...edges].sort((a, b) => a - b);
  return cuts.slice(1).flatMap((end, index): PhrasingContent[] => {
    const start = cuts[index]!;
    const value = node.value.slice(start - from, end - from);
    return [
      covered(start, end) ? markOf(value) : { type: 'text', value },
      ...ending
        .filter((span) => Math.min(span.end, to) === end)
        .map((span) => refOf(span.index)),
    ];
  });
};

/**
 * A remark plugin that marks the statements `citations` support in the
 * message `text` it parses, each followed by a reference to its source.
 */
export const remarkCitations = (args: {
  text: string;
  citations: readonly MessageCitation[];
}) => {
  const spans = toSpans(args.text, args.citations);
  return () => (tree: Root) => {
    if (!spans.length) return;
    const leaves = new Map(leavesOf(tree).map((leaf) => [leaf.node, leaf]));
    const endings = new Map<Nodes, Span[]>();
    const unplaced: Span[] = [];
    for (const span of spans) {
      const last = [...leaves.values()]
        .filter((leaf) => leaf.from < span.end && leaf.to > span.start)
        .at(-1);
      if (last) endings.set(last.node, [...(endings.get(last.node) ?? []), span]);
      else unplaced.push(span);
    }
    const walk = (parent: { children: Nodes[] }) => {
      parent.children = parent.children.flatMap((child): Nodes[] => {
        const leaf = leaves.get(child);
        if (!leaf) {
          if ('children' in child && !isLeaf(child)) walk(child as { children: Nodes[] });
          return [child];
        }
        const ending = endings.get(child) ?? [];
        if (child.type === 'text') return cut({ ...leaf, node: child }, spans, ending);
        return [child, ...ending.map((span) => refOf(span.index))];
      });
    };
    walk(tree as { children: Nodes[] });
    if (unplaced.length) {
      tree.children.push({ type: 'paragraph', children: unplaced.map((span) => refOf(span.index)) });
    }
  };
};
