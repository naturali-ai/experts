import { readFile } from 'node:fs/promises';
import { describe, expect, it } from 'vitest';

const read = (path: string) => readFile(new URL(path, import.meta.url), 'utf8');
const names = (text: string, pattern: RegExp) =>
  [...new Set([...text.matchAll(pattern)].map((match) => match[1]!))].sort();

const styles = await read('../styles.css');
const guide = await read('../../../docs/guides/theme.md');
const root = styles.slice(styles.indexOf(':root {'), styles.indexOf('\n}'));

const declared = names(root, /^\s*(--experts-[a-z-]+):/gm);
const withoutDefault = names(styles, /var\(\s*(--experts-[a-z-]+)\s*\)/g);
const withDefault = names(styles, /var\(\s*(--experts-[a-z-]+)\s*,/g);
const documented = names(guide, /(--experts-[a-z-]+)/g);

describe('the theme variables', () => {
  it('every variable has a default, on :root or where it is used', () => {
    expect(declared.length).toBeGreaterThan(0);
    expect(withoutDefault.filter((name) => !declared.includes(name))).toEqual([]);
  });

  it('the guide lists every variable that shapes a part', () => {
    expect(withDefault.length).toBeGreaterThan(0);
    expect(withDefault.filter((name) => !documented.includes(name))).toEqual([]);
  });

  it('the guide names no variable the styles lack', () => {
    const known = [...declared, ...withDefault];
    expect(documented.filter((name) => !known.includes(name))).toEqual([]);
  });
});
