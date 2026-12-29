import { readdirSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const SOURCES = new URL('../src/server/', import.meta.url);

const sources = readdirSync(SOURCES, { recursive: true, encoding: 'utf8' })
  .filter((file) => file.endsWith('.ts'))
  .map((file) => ({ file, text: readFileSync(new URL(file, SOURCES), 'utf8') }));

const matching = (pattern: RegExp) =>
  sources.filter(({ text }) => pattern.test(text)).map(({ file }) => file);

describe('the handler', () => {
  it('reads every request body through readJson', () => {
    expect(
      matching(/\.(json|text|formData|arrayBuffer|blob)\(\)|\brequest\.body\b/),
    ).toEqual(['readJson.ts']);
  });

  it('answers every refusal it relays through relayRefusal', () => {
    expect(matching(/status:\s*[\w.]*refusal\.status\b|errorResponse\(\{\s*status,/)).toEqual([
      'errors.ts',
    ]);
  });
});
