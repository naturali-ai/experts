// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react';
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
import { ticksOf } from '../src/react/components/DatasetVisualization.js';
import { toCsv } from '../src/react/components/csv.js';

afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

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

  it('leaves the last rows out while the tail is off, even when the parent passes them', () => {
    render(
      <DatasetVisualization kind="sample" status="ready" data={sample} settings={sampleDefaults} onSettingsChange={vi.fn()} />,
    );
    const rows = within(screen.getByRole('table')).getAllByRole('row');
    // Header and the two first rows only: no gap, no last row.
    expect(rows).toHaveLength(3);
    expect(screen.queryByText('…')).toBeNull();
    expect(screen.getByText('2 of 365 rows')).toBeTruthy();
  });

  it('never draws a row twice when the first and last rows overlap', () => {
    const overlapping: DatasetSample = {
      columns,
      rows: [
        ['2025-01-01', 'Norte', 6.1],
        ['2025-01-02', 'Sul', 7.2],
        ['2025-01-03', 'Leste', 4.4],
      ],
      tail: [
        ['2025-01-03', 'Leste', 4.4],
        ['2025-01-04', 'Oeste', 2.2],
      ],
      total: 4,
    };
    render(
      <DatasetVisualization
        kind="sample"
        status="ready"
        data={overlapping}
        settings={{ ...sampleDefaults, showTail: true, tail: 2 }}
        onSettingsChange={vi.fn()}
      />,
    );
    const rows = within(screen.getByRole('table')).getAllByRole('row');
    // Header, rows 1 to 3 and row 4 once; no gap between them.
    expect(rows).toHaveLength(5);
    expect(within(rows[4]!).getByRole('rowheader').textContent).toBe('4');
    expect(within(rows[4]!).getByText('Oeste')).toBeTruthy();
    expect(screen.queryByText('…')).toBeNull();
    expect(screen.getByText('4 of 4 rows')).toBeTruthy();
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

  it('says nothing of missing columns until the answer that names them is ready', () => {
    const panel = (status: 'loading' | 'failed' | 'ready') => (
      <DatasetVisualization
        kind="time_series"
        status={status}
        data={null}
        columns={[]}
        settings={timeSeriesDefaults([])}
        onSettingsChange={vi.fn()}
      />
    );
    const { rerender } = render(panel('loading'));
    expect(screen.queryByText('This dataset has no date column.')).toBeNull();
    expect(screen.getByText('Loading…')).toBeTruthy();
    rerender(panel('failed'));
    expect(screen.queryByText('This dataset has no date column.')).toBeNull();
    expect(screen.getByRole('alert')).toBeTruthy();
    rerender(panel('ready'));
    expect(screen.getByText('This dataset has no date column.')).toBeTruthy();
  });

  it('gives the reason of a failure and a retry, over the previous answer', () => {
    const onRetry = vi.fn();
    render(
      <DatasetVisualization
        kind="sample"
        status="failed"
        error="No connection."
        onRetry={onRetry}
        data={sample}
        settings={sampleDefaults}
        onSettingsChange={vi.fn()}
      />,
    );
    expect(screen.getByRole('alert').textContent).toContain('No connection. Below is the previous result.');
    expect(screen.getByRole('table')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
    expect(onRetry).toHaveBeenCalledOnce();
  });

  it('reports a number once typing pauses, within the bounds, and never an emptied field', () => {
    vi.useFakeTimers();
    const onSettingsChange = vi.fn();
    render(
      <DatasetVisualization kind="sample" status="ready" data={sample} settings={sampleDefaults} onSettingsChange={onSettingsChange} />,
    );
    const rows = screen.getByLabelText<HTMLInputElement>('First rows');
    fireEvent.change(rows, { target: { value: '' } });
    act(() => vi.advanceTimersByTime(1000));
    expect(onSettingsChange).not.toHaveBeenCalled();
    fireEvent.change(rows, { target: { value: '5' } });
    fireEvent.change(rows, { target: { value: '5000' } });
    expect(onSettingsChange).not.toHaveBeenCalled();
    act(() => vi.advanceTimersByTime(1000));
    expect(onSettingsChange).toHaveBeenCalledOnce();
    expect(onSettingsChange).toHaveBeenCalledWith({ ...sampleDefaults, head: 1000 });
  });

  it('holds a range whose minimum is above its maximum, and reports both bounds once fixed', () => {
    const onSettingsChange = vi.fn();
    const settings = { ...histogramDefaults(columns), min: '5' };
    render(
      <DatasetVisualization
        kind="histogram"
        status="ready"
        data={null}
        columns={columns}
        settings={settings}
        onSettingsChange={onSettingsChange}
      />,
    );
    const max = screen.getByLabelText('Maximum');
    fireEvent.change(max, { target: { value: '2' } });
    fireEvent.blur(max);
    expect(screen.getByRole('alert').textContent).toBe('The minimum is above the maximum.');
    expect(onSettingsChange).not.toHaveBeenCalled();
    const min = screen.getByLabelText('Minimum');
    fireEvent.change(min, { target: { value: '1' } });
    fireEvent.blur(min);
    expect(onSettingsChange).toHaveBeenCalledWith({ ...settings, min: '1', max: '2' });
  });

  it('keeps column names as the file has them, with their type, and marks empty cells', () => {
    render(
      <DatasetVisualization
        kind="sample"
        status="ready"
        data={{ columns, rows: [['2025-01-01', null, 0]], tail: [], total: 1 }}
        settings={sampleDefaults}
        onSettingsChange={vi.fn()}
      />,
    );
    expect(screen.getByRole('columnheader', { name: /^score\s*number$/ })).toBeTruthy();
    const cells = screen.getAllByRole('cell').map((cell) => cell.textContent);
    expect(cells).toEqual(['2025-01-01', 'empty', '0']);
  });

  it('puts each point at its date, so an interval without rows leaves a gap', () => {
    const { container } = render(
      <DatasetVisualization
        kind="time_series"
        status="ready"
        data={{
          time_column: 'date',
          value_column: null,
          interval: 'year',
          aggregation: 'count',
          points: [
            { time: '2020-01-01', value: 1 },
            { time: '2021-01-01', value: 2 },
            { time: '2024-01-01', value: 3 },
          ],
        }}
        columns={columns}
        settings={timeSeriesDefaults(columns)}
        onSettingsChange={vi.fn()}
      />,
    );
    const [first, second, third] = [...container.querySelectorAll('circle')].map((dot) => Number(dot.getAttribute('cx')));
    expect((third! - second!) / (second! - first!)).toBeCloseTo(1095 / 366, 5);
  });
});

describe('ticksOf', () => {
  it('covers the values in round steps', () => {
    expect(ticksOf(0, 31)).toEqual([0, 20, 40]);
    expect(ticksOf(5.9, 6.4)).toEqual([5.8, 6, 6.2, 6.4]);
    expect(ticksOf(0, 1, true)).toEqual([0, 1]);
    expect(ticksOf(0, 0)[0]).toBe(0);
  });
});

describe('toCsv', () => {
  it('quotes only the values that need it, and leaves an empty cell empty', () => {
    const rows = [
      ['a', 'b'],
      ['x, "y"', null],
      [1.5, 'one\ntwo'],
    ];
    expect(toCsv(rows)).toBe('a,b\r\n"x, ""y""",\r\n1.5,"one\ntwo"');
  });
});

describe('the charts’ interactions', () => {
  const series = {
    kind: 'time_series' as const,
    status: 'ready' as const,
    columns: [
      { name: 'date', type: 'date' as const },
      { name: 'score', type: 'number' as const },
    ],
    settings: { timeColumn: 'date', valueColumn: null, interval: 'month' as const, aggregation: 'count' as const },
    data: {
      time_column: 'date',
      value_column: null,
      interval: 'month' as const,
      aggregation: 'count' as const,
      points: [
        { time: '2025-01-01', value: 3 },
        { time: '2025-02-01', value: 7 },
      ],
    },
  };

  it('averages a value just chosen, instead of still counting rows', () => {
    const onSettingsChange = vi.fn();
    render(<DatasetVisualization {...series} onSettingsChange={onSettingsChange} />);
    fireEvent.change(screen.getByLabelText('Value'), { target: { value: 'score' } });
    expect(onSettingsChange).toHaveBeenCalledWith({ ...series.settings, valueColumn: 'score', aggregation: 'mean' });
  });

  it('keeps the value read by touch once the finger lifts, and drops the mouse’s', () => {
    render(<DatasetVisualization {...series} onSettingsChange={() => {}} />);
    const chart = screen.getByRole('img');
    chart.getBoundingClientRect = () => ({ left: 0, width: 640 }) as DOMRect;
    const summary = document.querySelector('.experts-dataset__reading')!;
    const before = summary.textContent;
    const send = (type: string, pointerType: string) =>
      act(() => {
        chart.dispatchEvent(
          Object.assign(new MouseEvent(type, { bubbles: true, clientX: 620, relatedTarget: document.body }), { pointerType }),
        );
      });
    send('pointerdown', 'touch');
    expect(summary.textContent).toContain(': 7');
    send('pointerout', 'touch');
    expect(summary.textContent).toContain(': 7');
    send('pointermove', 'mouse');
    send('pointerout', 'mouse');
    expect(summary.textContent).toBe(before);
  });

  it('says the chosen range holds no value, instead of an empty chart', () => {
    const { container } = render(
      <DatasetVisualization
        kind="histogram"
        status="ready"
        columns={series.columns}
        settings={{ column: 'score', bins: 1, min: '90', max: '99' }}
        data={{ column: 'score', count: 0, outside: 4, min: null, max: null, bins: [{ start: 90, end: 99, count: 0 }] }}
        onSettingsChange={() => {}}
      />,
    );
    expect(container.querySelector('svg')).toBeNull();
    expect(screen.getByText('No values in the chosen range.')).toBeTruthy();
  });
});
