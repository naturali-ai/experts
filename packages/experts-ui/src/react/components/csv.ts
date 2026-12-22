import type { DatasetCell } from '../../shared/visualizations.js';

const field = (cell: DatasetCell): string => {
  const text = cell === null ? '' : String(cell);
  return /[",\r\n]/.test(text) ? `"${text.replaceAll('"', '""')}"` : text;
};

/** Rows as CSV (RFC 4180): commas, CRLF, quotes only where a value needs them. */
export const toCsv = (rows: readonly (readonly DatasetCell[])[]): string =>
  rows.map((row) => row.map(field).join(',')).join('\r\n');

/** Saves `rows` as `<name>.csv` from the browser. */
export const downloadCsv = (name: string, rows: readonly (readonly DatasetCell[])[]) => {
  // The mark tells a spreadsheet the file is UTF-8, so accents survive.
  const url = URL.createObjectURL(new Blob(['\uFEFF', toCsv(rows)], { type: 'text/csv;charset=utf-8' }));
  const link = document.createElement('a');
  link.href = url;
  link.download = `${name.replace(/[\\/:*?"<>|]+/g, ' ').replace(/\s+/g, ' ').trim()}.csv`;
  link.click();
  // Not at once: the browser may still be reading it.
  setTimeout(() => URL.revokeObjectURL(url), 1000);
};
