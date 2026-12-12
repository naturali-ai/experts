'use client';

import type { Presentation as PresentationData, PresentationItem } from '../react/index.js';
import type { DataMessages } from './messages.js';

/** A presentation value as the person reads it. */
export const formatItem = (item: PresentationItem, text: DataMessages): string => {
  if (typeof item.value === 'string') {
    return item.format === 'date' ? text.formatDate(item.value) : item.value;
  }
  switch (item.format) {
    case 'currency':
      return item.currency
        ? text.formatCurrency(item.value, item.currency)
        : text.formatNumber(item.value);
    case 'percent':
      return text.formatPercent(item.value);
    default:
      return text.formatNumber(item.value);
  }
};

export type PresentationProps = { presentation: PresentationData; text: DataMessages };

/** A node's result drawn from its `presentation`: the summary, the rows, the indicators. */
export const Presentation = ({ presentation, text }: PresentationProps) => (
  <div className="experts-presentation">
    {presentation.summary ? (
      <div className="experts-presentation__summary">
        <p className="experts-label">{presentation.summary.label}</p>
        <p className="experts-presentation__headline">{formatItem(presentation.summary, text)}</p>
      </div>
    ) : null}
    {presentation.rows.length ? (
      <table className="experts-presentation__rows">
        <tbody>
          {presentation.rows.map((row, index) => (
            <tr
              key={`${row.label}-${index}`}
              data-emphasis={row.emphasis || undefined}
              data-deduction={row.deduction || undefined}
            >
              <th scope="row">{row.label}</th>
              <td>{formatItem(row, text)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    ) : null}
    {presentation.indicators.length ? (
      <dl className="experts-presentation__indicators">
        {presentation.indicators.map((item, index) => (
          <div key={`${item.label}-${index}`}>
            <dt className="experts-label">{item.label}</dt>
            <dd>{formatItem(item, text)}</dd>
          </div>
        ))}
      </dl>
    ) : null}
  </div>
);
