// @vitest-environment jsdom
import { cleanup, render, screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  DatasetVisualization,
  sampleDefaults,
  timeSeriesDefaults,
  histogramDefaults,
  type DatasetColumn,
  type DatasetHistogram,
  type DatasetSample,
  type DatasetTimeSeries,
} from '../src/react/index.js';

afterEach(cleanup);

const columns: DatasetColumn[] = [
  { name: 'date', type: 'date' },
  { name: 'region', type: 'text' },
  { name: 'score', type: 'number' },
];

const sample: DatasetSample = {
  columns,
  rows: [
    ['2025-01-01', 'Norte', 6.1],
    ['2025-01-02', 'Sul', 7.2],
  ],
  tail: [['2025-12-31', 'Sul', 5.5]],
  total: 365,
};

describe('DatasetVisualization', () => {
  it('draws the first rows, a gap and the last rows, numbered from the file end', () => {
    const onSettingsChange = vi.fn();
    render(
      <DatasetVisualization
        kind="sample"
        status="ready"
        data={sample}
        settings={{ ...sampleDefaults, showTail: true, tail: 1 }}
        onSettingsChange={onSettingsChange}
      />,
    );
    const rows = within(screen.getByRole('table')).getAllByRole('row');
    // Header, two first rows, the gap and the last row.
    expect(rows).toHaveLength(5);
    expect(within(rows[4]!).getByRole('rowheader').textContent).toBe('365');
    expect(screen.getByText('3 of 365 rows')).toBeTruthy();
  });

  it('reports a change of the tail checkbox to the parent', async () => {
    const onSettingsChange = vi.fn();
    render(
      <DatasetVisualization kind="sample" status="ready" data={sample} settings={sampleDefaults} onSettingsChange={onSettingsChange} />,
    );
    screen.getByRole('checkbox').click();
    expect(onSettingsChange).toHaveBeenCalledWith({ ...sampleDefaults, showTail: true });
  });

  it('draws one bar per bin and says how many values fell outside the range', () => {
    const histogram: DatasetHistogram = {
      column: 'score',
      count: 4,
      outside: 1,
      min: 0,
      max: 10,
      bins: [
        { start: 0, end: 5, count: 1 },
        { start: 5, end: 10, count: 3 },
      ],
    };
    const { container } = render(
      <DatasetVisualization
        kind="histogram"
        status="ready"
        data={histogram}
        columns={columns}
        settings={histogramDefaults(columns)}
        onSettingsChange={vi.fn()}
      />,
    );
    expect(container.querySelectorAll('rect')).toHaveLength(2);
    expect(screen.getByText('4 values from 0 to 10; 1 outside the range')).toBeTruthy();
  });

  it('draws a line for the time series and refuses to draw without a date column', () => {
    const series: DatasetTimeSeries = {
      time_column: 'date',
      value_column: null,
      interval: 'month',
      aggregation: 'count',
      points: [
        { time: '2025-01-01', value: 31 },
        { time: '2025-02-01', value: 28 },
      ],
    };
    const { container, unmount } = render(
      <DatasetVisualization
        kind="time_series"
        status="ready"
        data={series}
        columns={columns}
        settings={timeSeriesDefaults(columns)}
        onSettingsChange={vi.fn()}
      />,
    );
    expect(container.querySelectorAll('circle')).toHaveLength(2);
    unmount();
    render(
      <DatasetVisualization
        kind="time_series"
        status="ready"
        data={null}
        columns={[{ name: 'score', type: 'number' }]}
        settings={{ timeColumn: '', valueColumn: null, interval: 'month', aggregation: 'count' }}
        onSettingsChange={vi.fn()}
      />,
    );
    expect(screen.getByText('This dataset has no date column.')).toBeTruthy();
  });
});
