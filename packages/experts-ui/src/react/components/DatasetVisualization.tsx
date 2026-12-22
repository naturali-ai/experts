'use client';

import type { ReactNode } from 'react';
import {
  DATASET_TIME_SERIES_AGGREGATIONS,
  DATASET_TIME_SERIES_INTERVALS,
  type DatasetCell,
  type DatasetColumn,
  type DatasetHistogram,
  type DatasetSample,
  type DatasetTimeSeries,
} from '../../shared/visualizations.js';
import type { DatasetVisualizationMessages } from './messages.js';
import { useDatasetText } from './strings.js';

export type SampleSettings = {
  /** Rows of the first part; `0` leaves it out. */
  head: number;
  showTail: boolean;
  /** Rows of the last part, when `showTail`. */
  tail: number;
};

export type TimeSeriesSettings = {
  timeColumn: string;
  /** `null` counts the rows of each interval. */
  valueColumn: string | null;
  interval: DatasetTimeSeries['interval'];
  aggregation: DatasetTimeSeries['aggregation'];
};

/** The range's bounds are the inputs' text: empty means the column's own bound. */
export type HistogramSettings = {
  column: string;
  bins: number;
  min: string;
  max: string;
};

export type DatasetVisualizationStatus = 'loading' | 'ready' | 'failed';

// The server's bounds (`limit`, `tail` and `bins` in the datasets API).
const MAX_ROWS = 1000;
const MAX_BINS = 100;

const namesOf = (columns: DatasetColumn[], type: DatasetColumn['type']) =>
  columns.filter((column) => column.type === type).map((column) => column.name);

export const sampleDefaults: SampleSettings = { head: 10, showTail: false, tail: 5 };

/** The first date column, counting rows per month. */
export const timeSeriesDefaults = (columns: DatasetColumn[]): TimeSeriesSettings => ({
  timeColumn: namesOf(columns, 'date')[0] ?? '',
  valueColumn: null,
  interval: 'month',
  aggregation: 'count',
});

/** The first number column, in 20 bins over its own range. */
export const histogramDefaults = (columns: DatasetColumn[]): HistogramSettings => ({
  column: namesOf(columns, 'number')[0] ?? '',
  bins: 20,
  min: '',
  max: '',
});

/** The text of a number input, as a number; `null` when it is empty or not one. */
export const numberOf = (text: string): number | null => {
  if (text.trim() === '') return null;
  const value = Number(text);
  return Number.isFinite(value) ? value : null;
};

type Part<Data, Settings> = {
  status: DatasetVisualizationStatus;
  data: Data | null;
  settings: Settings;
  onSettingsChange: (settings: Settings) => void;
  /** The version's columns, which the controls choose from. */
  columns: DatasetColumn[];
};

type Shared = {
  messages?: Partial<DatasetVisualizationMessages>;
  className?: string;
};

export type DatasetVisualizationProps = Shared &
  (
    | ({ kind: 'sample' } & Omit<Part<DatasetSample, SampleSettings>, 'columns'>)
    | ({ kind: 'time_series' } & Part<DatasetTimeSeries, TimeSeriesSettings>)
    | ({ kind: 'histogram' } & Part<DatasetHistogram, HistogramSettings>)
  );

type Body<Data, Settings> = Part<Data, Settings> & { text: DatasetVisualizationMessages };

const clamp = (value: number, min: number, max: number) =>
  Number.isFinite(value) ? Math.min(max, Math.max(min, Math.trunc(value))) : min;

/** A whole number from `min` to `max`; anything else typed becomes the nearest bound. */
const NumberField = (props: {
  label: string;
  value: number;
  min: number;
  max: number;
  disabled?: boolean;
  onChange: (value: number) => void;
}) => (
  <label>
    {props.label}
    <input
      type="number"
      min={props.min}
      max={props.max}
      value={props.value}
      disabled={props.disabled}
      onChange={(event) => props.onChange(clamp(Number(event.target.value), props.min, props.max))}
    />
  </label>
);

/** A range bound, kept as typed: empty is the column's own. */
const BoundField = (props: { label: string; placeholder: string; value: string; onChange: (value: string) => void }) => (
  <label>
    {props.label}
    <input
      type="number"
      placeholder={props.placeholder}
      value={props.value}
      onChange={(event) => props.onChange(event.target.value)}
    />
  </label>
);

const Select = <T extends string>(props: {
  label: string;
  value: T;
  options: ReadonlyArray<{ value: T; label: string }>;
  disabled?: boolean;
  onChange: (value: T) => void;
}) => (
  <label>
    {props.label}
    <select value={props.value} disabled={props.disabled} onChange={(event) => props.onChange(event.target.value as T)}>
      {props.options.map((option) => (
        <option key={option.value} value={option.value}>
          {option.label}
        </option>
      ))}
    </select>
  </label>
);

const asOptions = (names: string[]) => names.map((name) => ({ value: name, label: name }));

const Notice = ({ children }: { children: ReactNode }) => <p role="status">{children}</p>;

/** Loading or a failure, under the controls; nothing once the answer is in. */
const Status = ({ status, text }: { status: DatasetVisualizationStatus; text: DatasetVisualizationMessages }) =>
  status === 'loading' ? <Notice>{text.loading}</Notice> : status === 'failed' ? <p role="alert">{text.failed}</p> : null;

const CHART = { width: 640, height: 240, pad: 32 };

/** An SVG chart with its baseline; `children` draws in `CHART`'s coordinates. */
const Chart = ({ label, children }: { label: string; children: ReactNode }) => (
  <svg role="img" aria-label={label} viewBox={`0 0 ${CHART.width} ${CHART.height}`} width="100%">
    <line
      x1={CHART.pad}
      y1={CHART.height - CHART.pad}
      x2={CHART.width - CHART.pad}
      y2={CHART.height - CHART.pad}
      stroke="currentColor"
    />
    {children}
  </svg>
);

/** Rows numbered from `first`, their place in the file. */
const Rows = ({ rows, first }: { rows: DatasetCell[][]; first: number }) => (
  <>
    {rows.map((cells, index) => (
      <tr key={first + index}>
        <th scope="row">{first + index}</th>
        {cells.map((cell, position) => (
          <td key={position}>{cell}</td>
        ))}
      </tr>
    ))}
  </>
);

const SampleBody = ({ status, data, settings, onSettingsChange: change, text }: Omit<Body<DatasetSample, SampleSettings>, 'columns'>) => {
  const shown = data ? data.rows.length + data.tail.length : 0;
  return (
    <>
      <fieldset>
        <legend>{text.sample}</legend>
        <NumberField
          label={text.headRows}
          value={settings.head}
          min={0}
          max={MAX_ROWS}
          onChange={(head) => change({ ...settings, head })}
        />
        <label>
          <input
            type="checkbox"
            checked={settings.showTail}
            onChange={(event) => change({ ...settings, showTail: event.target.checked })}
          />
          {text.showTail}
        </label>
        <NumberField
          label={text.tailRows}
          value={settings.tail}
          min={0}
          max={MAX_ROWS}
          disabled={!settings.showTail}
          onChange={(tail) => change({ ...settings, tail })}
        />
      </fieldset>
      <Status status={status} text={text} />
      {data && shown === 0 ? <Notice>{text.noRows}</Notice> : null}
      {data && shown > 0 ? (
        <table>
          <caption>{text.rowsShown(shown, data.total)}</caption>
          <thead>
            <tr>
              <th scope="col">{text.rowNumber}</th>
              {data.columns.map((column) => (
                <th key={column.name} scope="col">
                  {column.name}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            <Rows rows={data.rows} first={1} />
            {data.rows.length && data.tail.length ? (
              <tr aria-hidden="true">
                <td colSpan={data.columns.length + 1}>…</td>
              </tr>
            ) : null}
            <Rows rows={data.tail} first={data.total - data.tail.length + 1} />
          </tbody>
        </table>
      ) : null}
    </>
  );
};

const extent = (values: number[]) =>
  values.reduce<[number, number]>(
    ([low, high], value) => [Math.min(low, value), Math.max(high, value)],
    [Infinity, -Infinity],
  );

const Line = ({ data, text }: { data: DatasetTimeSeries; text: DatasetVisualizationMessages }) => {
  const { width, height, pad } = CHART;
  const { points } = data;
  const [low, high] = extent(points.map((point) => point.value));
  const x = (index: number) => (points.length === 1 ? width / 2 : pad + (index * (width - 2 * pad)) / (points.length - 1));
  const y = (value: number) => (high === low ? height / 2 : height - pad - ((value - low) / (high - low)) * (height - 2 * pad));
  const first = points[0];
  const last = points[points.length - 1];
  return (
    <Chart label={`${text.timeSeries}: ${data.value_column ?? text.countRows}`}>
      <path
        d={points.map((point, index) => `${index ? 'L' : 'M'}${x(index)},${y(point.value)}`).join(' ')}
        fill="none"
        stroke="currentColor"
        strokeWidth={2}
      />
      {points.map((point, index) => (
        <circle key={point.time} cx={x(index)} cy={y(point.value)} r={3}>
          <title>{`${point.time}: ${text.formatNumber(point.value)}`}</title>
        </circle>
      ))}
      {first && last ? (
        <>
          <text x={pad} y={height - 8}>
            {first.time}
          </text>
          <text x={width - pad} y={height - 8} textAnchor="end">
            {last.time}
          </text>
        </>
      ) : null}
    </Chart>
  );
};

const TimeSeriesBody = ({ status, data, columns, settings, onSettingsChange: change, text }: Body<DatasetTimeSeries, TimeSeriesSettings>) => {
  const dates = namesOf(columns, 'date');
  if (dates.length === 0) return <Notice>{text.noDateColumn}</Notice>;
  const counting = settings.valueColumn === null;
  return (
    <>
      <fieldset>
        <legend>{text.timeSeries}</legend>
        <Select
          label={text.dateColumn}
          value={settings.timeColumn}
          options={asOptions(dates)}
          onChange={(timeColumn) => change({ ...settings, timeColumn })}
        />
        <Select
          label={text.valueColumn}
          value={settings.valueColumn ?? ''}
          options={[{ value: '', label: text.countRows }, ...asOptions(namesOf(columns, 'number'))]}
          onChange={(value) =>
            change({ ...settings, valueColumn: value || null, aggregation: value ? settings.aggregation : 'count' })
          }
        />
        <Select
          label={text.interval}
          value={settings.interval}
          options={DATASET_TIME_SERIES_INTERVALS.map((value) => ({ value, label: text.intervals[value] }))}
          onChange={(interval) => change({ ...settings, interval })}
        />
        <Select
          label={text.aggregation}
          value={counting ? 'count' : settings.aggregation}
          disabled={counting}
          options={DATASET_TIME_SERIES_AGGREGATIONS.map((value) => ({ value, label: text.aggregations[value] }))}
          onChange={(aggregation) => change({ ...settings, aggregation })}
        />
      </fieldset>
      <Status status={status} text={text} />
      {data ? data.points.length ? <Line data={data} text={text} /> : <Notice>{text.noPoints}</Notice> : null}
    </>
  );
};

const Bars = ({ data, text }: { data: DatasetHistogram; text: DatasetVisualizationMessages }) => {
  const { width, height, pad } = CHART;
  const peak = Math.max(0, ...data.bins.map((bin) => bin.count));
  const barWidth = (width - 2 * pad) / data.bins.length;
  return (
    <Chart label={`${text.histogram}: ${data.column}`}>
      {data.bins.map((bin, index) => {
        const barHeight = peak ? (bin.count / peak) * (height - 2 * pad) : 0;
        return (
          <rect
            key={index}
            x={pad + index * barWidth + 1}
            y={height - pad - barHeight}
            width={Math.max(0, barWidth - 2)}
            height={barHeight}
            fill="currentColor"
          >
            <title>{`${text.formatNumber(bin.start)} – ${text.formatNumber(bin.end)}: ${text.formatNumber(bin.count)}`}</title>
          </rect>
        );
      })}
    </Chart>
  );
};

const HistogramBody = ({ status, data, columns, settings, onSettingsChange: change, text }: Body<DatasetHistogram, HistogramSettings>) => {
  const numbers = namesOf(columns, 'number');
  if (numbers.length === 0) return <Notice>{text.noNumberColumn}</Notice>;
  return (
    <>
      <fieldset>
        <legend>{text.histogram}</legend>
        <Select
          label={text.column}
          value={settings.column}
          options={asOptions(numbers)}
          onChange={(column) => change({ ...settings, column })}
        />
        <NumberField
          label={text.bins}
          value={settings.bins}
          min={1}
          max={MAX_BINS}
          onChange={(bins) => change({ ...settings, bins })}
        />
        <BoundField
          label={text.rangeMin}
          placeholder={text.rangeMinPlaceholder}
          value={settings.min}
          onChange={(min) => change({ ...settings, min })}
        />
        <BoundField
          label={text.rangeMax}
          placeholder={text.rangeMaxPlaceholder}
          value={settings.max}
          onChange={(max) => change({ ...settings, max })}
        />
      </fieldset>
      <Status status={status} text={text} />
      {data && data.min !== null && data.max !== null ? (
        <p>{text.histogramSummary({ count: data.count, outside: data.outside, min: data.min, max: data.max })}</p>
      ) : null}
      {data ? data.bins.length ? <Bars data={data} text={text} /> : <Notice>{text.noValues}</Notice> : null}
    </>
  );
};

/**
 * One visualization of a dataset version, drawn from the server's answer and
 * with its own controls: `kind` picks the sample (first and last rows), the
 * time series or the histogram. It is controlled: the parent fetches the
 * answer for `settings` and hands it back as `data`, and each change of a
 * control comes out through `onSettingsChange`, within the server's bounds.
 * The words follow the locale (`experts.dataset.*`); `messages` replaces them.
 */
export const DatasetVisualization = (props: DatasetVisualizationProps) => {
  const text = useDatasetText(props.messages);
  const className = ['experts-dataset', props.className].filter(Boolean).join(' ');
  return (
    <section className={className}>
      {props.kind === 'sample' ? (
        <SampleBody {...props} text={text} />
      ) : props.kind === 'time_series' ? (
        <TimeSeriesBody {...props} text={text} />
      ) : (
        <HistogramBody {...props} text={text} />
      )}
    </section>
  );
};
