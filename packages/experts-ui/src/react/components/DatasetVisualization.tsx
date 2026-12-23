'use client';

import {
  useEffect,
  useId,
  useRef,
  useState,
  type KeyboardEvent,
  type PointerEvent,
  type ReactNode,
} from 'react';
import {
  DATASET_TIME_SERIES_AGGREGATIONS,
  DATASET_TIME_SERIES_INTERVALS,
  type DatasetCell,
  type DatasetColumn,
  type DatasetHistogram,
  type DatasetSample,
  type DatasetTimeSeries,
} from '../../shared/visualizations.js';
import { downloadCsv } from './csv.js';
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
  /** Why it failed, when `status` is `failed`; the generic text without it. */
  error?: string;
  /** Asks again after a failure; without it a failure has no "Try again". */
  onRetry?: () => void;
  /** Goes back to the starting settings; without it there is no such button. */
  onReset?: () => void;
  messages?: Partial<DatasetVisualizationMessages>;
  className?: string;
};

export type DatasetVisualizationProps = Shared &
  (
    | ({ kind: 'sample' } & Omit<Part<DatasetSample, SampleSettings>, 'columns'>)
    | ({ kind: 'time_series' } & Part<DatasetTimeSeries, TimeSeriesSettings>)
    | ({ kind: 'histogram' } & Part<DatasetHistogram, HistogramSettings>)
  );

type Body<Data, Settings> = Part<Data, Settings> &
  Pick<Shared, 'error' | 'onRetry'> & {
    /** The id of the panel's heading, which names its controls. */
    titleId: string;
    text: DatasetVisualizationMessages;
  };

const clamp = (value: number, min: number, max: number) =>
  Number.isFinite(value) ? Math.min(max, Math.max(min, Math.trunc(value))) : min;

/** How long typing pauses before a field's text becomes a setting, so each key isn't a request. */
const TYPING_PAUSE = 400;

/** Runs `commit`, as last rendered, once `draft` stops changing; `null` has nothing to commit. */
const useTypingPause = (draft: unknown, commit: () => void) => {
  const latest = useRef(commit);
  useEffect(() => {
    latest.current = commit;
  });
  useEffect(() => {
    if (draft === null) return;
    const timer = setTimeout(() => latest.current(), TYPING_PAUSE);
    return () => clearTimeout(timer);
  }, [draft]);
};

const onEnter = (run: () => void) => (event: KeyboardEvent) => {
  if (event.key === 'Enter') run();
};

/**
 * A whole number from `min` to `max`: anything else typed becomes the nearest
 * bound once typing pauses. An emptied field waits, and goes back to its value
 * when left.
 */
const NumberField = (props: {
  label: string;
  value: number;
  min: number;
  max: number;
  disabled?: boolean;
  onChange: (value: number) => void;
}) => {
  const [draft, setDraft] = useState<string | null>(null);
  const commit = () => {
    const typed = draft === null ? null : numberOf(draft);
    if (typed === null) return;
    setDraft(null);
    const value = clamp(typed, props.min, props.max);
    if (value !== props.value) props.onChange(value);
  };
  useTypingPause(draft, commit);
  return (
    <label>
      {props.label}
      <input
        type="number"
        min={props.min}
        max={props.max}
        value={draft ?? props.value}
        disabled={props.disabled}
        onChange={(event) => setDraft(event.target.value)}
        onKeyDown={onEnter(commit)}
        onBlur={() => {
          commit();
          setDraft(null);
        }}
      />
    </label>
  );
};

type Range = Pick<HistogramSettings, 'min' | 'max'>;

/**
 * A range's two bounds, kept as typed: empty is the column's own. They become
 * settings together, and only while the minimum is not above the maximum.
 */
const RangeFields = (props: { value: Range; text: DatasetVisualizationMessages; onChange: (range: Range) => void }) => {
  const { value, text } = props;
  const [draft, setDraft] = useState<Range | null>(null);
  const problemId = useId();
  const shown = draft ?? value;
  const low = numberOf(shown.min);
  const high = numberOf(shown.max);
  const inverted = low !== null && high !== null && low > high;
  const commit = () => {
    if (!draft || inverted) return;
    setDraft(null);
    if (draft.min !== value.min || draft.max !== value.max) props.onChange(draft);
  };
  useTypingPause(draft, commit);
  const field = (name: keyof Range, label: string, placeholder: string) => (
    <label>
      {label}
      <input
        type="number"
        step="any"
        placeholder={placeholder}
        value={shown[name]}
        aria-invalid={inverted || undefined}
        aria-describedby={inverted ? problemId : undefined}
        onChange={(event) => setDraft({ ...shown, [name]: event.target.value })}
        onKeyDown={onEnter(commit)}
        onBlur={commit}
      />
    </label>
  );
  return (
    <>
      {field('min', text.rangeMin, text.rangeMinPlaceholder)}
      {field('max', text.rangeMax, text.rangeMaxPlaceholder)}
      {inverted ? (
        <p id={problemId} role="alert" className="experts-dataset__problem">
          {text.rangeInverted}
        </p>
      ) : null}
    </>
  );
};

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

/**
 * Loading or a failure, under the controls. The line is always there, so
 * nothing below it moves and a screen reader hears it change.
 */
const Status = (props: Pick<Shared, 'error' | 'onRetry'> & {
  status: DatasetVisualizationStatus;
  /** Whether an earlier answer is still drawn below. */
  stale: boolean;
  text: DatasetVisualizationMessages;
}) => {
  const { status, text } = props;
  return (
    <div className="experts-dataset__status">
      <p role="status">{status === 'loading' ? text.loading : ''}</p>
      {status === 'failed' ? (
        <div role="alert" className="experts-dataset__failure">
          <p>
            {props.error ?? text.failed}
            {props.stale ? ` ${text.stale}` : ''}
          </p>
          {props.onRetry ? (
            <button type="button" className="experts-link" onClick={props.onRetry}>
              {text.retry}
            </button>
          ) : null}
        </div>
      ) : null}
    </div>
  );
};

/** A table that scrolls on its own, by keyboard too, under a header that stays. */
const Scroll = ({ label, children }: { label: string; children: ReactNode }) => (
  <div className="experts-dataset__scroll" role="region" aria-label={label} tabIndex={0}>
    {children}
  </div>
);

const Download = (props: { name: string; header: string[]; rows: DatasetCell[][]; text: DatasetVisualizationMessages }) => (
  <button
    type="button"
    className="experts-link experts-dataset__download"
    onClick={() => downloadCsv(props.name, [props.header, ...props.rows])}
  >
    {props.text.download}
  </button>
);

/** The columns the server read and their types: why a visualization has none to use. */
const ColumnsFound = ({ columns, text }: { columns: DatasetColumn[]; text: DatasetVisualizationMessages }) =>
  columns.length ? <p className="experts-dataset__hint">{text.columnsFound(columns)}</p> : null;

/** Rows numbered from `first`, their place in the file. */
const Rows = (props: { rows: DatasetCell[][]; first: number; columns: ShownColumn[]; text: DatasetVisualizationMessages }) => (
  <>
    {props.rows.map((cells, index) => (
      <tr key={props.first + index}>
        <th scope="row">{props.text.formatNumber(props.first + index)}</th>
        {props.columns.map(({ position, type }) => {
          const cell = cells[position] ?? null;
          return (
            <td key={position} data-type={type}>
              {cell === null || cell === '' ? (
                <span className="experts-dataset__empty">{props.text.emptyCell}</span>
              ) : (
                <div className="experts-dataset__cell">{cell}</div>
              )}
            </td>
          );
        })}
      </tr>
    ))}
  </>
);

type ShownColumn = DatasetColumn & { position: number };

/** From this many columns on, the table gets a field to find one by name. */
const MANY_COLUMNS = 8;

const SampleTable = ({ data, titleId, text }: { data: DatasetSample; titleId: string; text: DatasetVisualizationMessages }) => {
  const [filter, setFilter] = useState('');
  const wanted = filter.trim().toLowerCase();
  const columns = data.columns
    .map((column, position): ShownColumn => ({ ...column, position }))
    .filter((column) => column.name.toLowerCase().includes(wanted));
  const rows = { columns, text };
  return (
    <>
      {data.columns.length >= MANY_COLUMNS ? (
        <label className="experts-dataset__filter">
          {text.filterColumns}
          <input type="search" value={filter} onChange={(event) => setFilter(event.target.value)} />
        </label>
      ) : null}
      {columns.length ? (
        <Scroll label={text.sampleTable}>
          <table aria-labelledby={titleId}>
            <caption>{text.rowsShown(data.rows.length + data.tail.length, data.total)}</caption>
            <thead>
              <tr>
                <th scope="col">{text.rowNumber}</th>
                {columns.map((column) => (
                  <th key={column.position} scope="col" data-type={column.type}>
                    {column.name}
                    <span className="experts-dataset__type">{text.columnTypes[column.type]}</span>
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              <Rows rows={data.rows} first={1} {...rows} />
              {data.rows.length && data.tail.length ? (
                <tr>
                  <td colSpan={columns.length + 1}>…</td>
                </tr>
              ) : null}
              <Rows rows={data.tail} first={data.total - data.tail.length + 1} {...rows} />
            </tbody>
          </table>
        </Scroll>
      ) : (
        <Notice>{text.noColumns}</Notice>
      )}
      <Download
        name={text.sample}
        header={data.columns.map((column) => column.name)}
        rows={[...data.rows, ...data.tail]}
        text={text}
      />
    </>
  );
};

const SampleBody = (props: Omit<Body<DatasetSample, SampleSettings>, 'columns'>) => {
  const { status, data, settings, onSettingsChange: change, titleId, text } = props;
  return (
    <>
      <fieldset aria-labelledby={titleId}>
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
        {settings.showTail ? (
          <NumberField
            label={text.tailRows}
            value={settings.tail}
            min={0}
            max={MAX_ROWS}
            onChange={(tail) => change({ ...settings, tail })}
          />
        ) : null}
      </fieldset>
      <Status status={status} error={props.error} onRetry={props.onRetry} stale={data !== null} text={text} />
      {data ? (
        data.rows.length + data.tail.length ? (
          <SampleTable data={data} titleId={titleId} text={text} />
        ) : (
          <Notice>{text.noRows}</Notice>
        )
      ) : null}
    </>
  );
};

/** The space around the plot: the value axis at the left, the other below. */
const PLOT = { left: 64, right: 12, top: 12, bottom: 28 };

/** Taller as it gets wider, so a wide chart isn't flattened. */
const heightFor = (width: number) => Math.round(Math.min(360, Math.max(240, width * 0.36)));

/** Round values from `low` to `high` or just past them, three to six; `whole` keeps them whole. */
export const ticksOf = (low: number, high: number, whole = false): number[] => {
  const [from, to] = low === high ? (low === 0 ? [0, 1] : [Math.min(0, low), Math.max(0, low)]) : [low, high];
  const rough = (to - from) / 3;
  const power = 10 ** Math.floor(Math.log10(rough));
  const round = [1, 2, 5, 10].map((times) => times * power).find((step) => step >= rough) ?? 10 * power;
  const step = whole ? Math.max(1, round) : round;
  const first = Math.floor(from / step);
  const last = Math.ceil(to / step);
  // `toPrecision` drops the float noise of `3 * 0.1`.
  return Array.from({ length: last - first + 1 }, (_, index) => Number(((first + index) * step).toPrecision(12)));
};

/** The element's own width, so a chart is drawn in real pixels and its text never shrinks. */
const useWidth = () => {
  const ref = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(640);
  useEffect(() => {
    if (!ref.current || typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(([entry]) => {
      if (entry) setWidth(Math.max(240, Math.round(entry.contentRect.width)));
    });
    observer.observe(ref.current);
    return () => observer.disconnect();
  }, []);
  return { ref, width };
};

type AxisLabel = { x: number; label: string };

/**
 * The labels that fit along `plot` pixels: always the two ends, and one between
 * them only where it touches neither. A character counts as 7px, the axis' 12px text.
 */
const fitting = (labels: AxisLabel[], plot: number) => {
  const ends = [labels[0], labels[labels.length - 1]];
  return labels.filter(
    (label) =>
      ends.includes(label) ||
      ends.every(
        (end) => Math.abs(label.x - end!.x) * plot >= (end!.label.length + label.label.length / 2) * 7 + 8,
      ),
  );
};

/**
 * A chart over a value axis: `draw` gets the scale and draws the marks. The
 * line above it reads `summary`, or the mark under the pointer; every value is
 * in the table below too, for the keyboard and screen readers.
 */
const Chart = (props: {
  label: string;
  ticks: number[];
  summary: string;
  /** Each mark's centre, from 0 to 1 along the plot, and what it reads. */
  marks: Array<{ at: number; reads: string }>;
  labels: AxisLabel[];
  text: DatasetVisualizationMessages;
  draw: (scale: { x: (at: number) => number; y: (value: number) => number; active: number | null }) => ReactNode;
}) => {
  const { ref, width } = useWidth();
  // The mark read, of the answer it was read in: another answer starts over.
  const [read, setRead] = useState<{ index: number; marks: string } | null>(null);
  const drawn = `${props.summary}|${props.marks.length}`;
  const active = read?.marks === drawn ? read.index : null;
  const { left, right, top, bottom } = PLOT;
  const height = heightFor(width);
  const low = props.ticks[0] ?? 0;
  const high = props.ticks[props.ticks.length - 1] ?? 1;
  const x = (at: number) => left + at * (width - left - right);
  const y = (value: number) => height - bottom - ((value - low) / (high - low)) * (height - top - bottom);
  const point = (event: PointerEvent<SVGSVGElement>) => {
    const box = event.currentTarget.getBoundingClientRect();
    if (!box.width) return;
    const at = (((event.clientX - box.left) / box.width) * width - left) / (width - left - right);
    let nearest: number | null = null;
    props.marks.forEach((mark, index) => {
      const best = nearest === null ? undefined : props.marks[nearest];
      if (!best || Math.abs(mark.at - at) < Math.abs(best.at - at)) nearest = index;
    });
    setRead(nearest === null ? null : { index: nearest, marks: drawn });
  };
  const reading = active === null ? undefined : props.marks[active];
  return (
    <div className="experts-dataset__chart" ref={ref}>
      <p className="experts-dataset__reading">{reading?.reads ?? props.summary}</p>
      <svg
        role="img"
        aria-label={props.label}
        viewBox={`0 0 ${width} ${height}`}
        width="100%"
        onPointerMove={point}
        onPointerDown={point}
        // A finger that lifts leaves too: what it read stays until the next tap.
        onPointerLeave={(event) => event.pointerType === 'mouse' && setRead(null)}
      >
        {props.ticks.map((tick) => (
          <g key={tick}>
            <line x1={left} x2={width - right} y1={y(tick)} y2={y(tick)} stroke="currentColor" />
            <text x={left - 8} y={y(tick)} textAnchor="end" dominantBaseline="middle">
              {props.text.formatNumber(tick)}
            </text>
          </g>
        ))}
        {props.draw({ x, y, active: reading ? active : null })}
        {fitting(props.labels, width - left - right).map((label, index) => (
          <text
            key={index}
            x={x(label.x)}
            y={height - 8}
            textAnchor={label.x < 0.1 ? 'start' : label.x > 0.9 ? 'end' : 'middle'}
          >
            {label.label}
          </text>
        ))}
      </svg>
    </div>
  );
};

/** A chart's values as a table, closed until asked for, and as a file. */
const ChartValues = (props: {
  name: string;
  header: string[];
  /** Each row as shown, and as the file has it. */
  rows: Array<{ shown: string[]; raw: DatasetCell[] }>;
  text: DatasetVisualizationMessages;
}) => (
  <div className="experts-dataset__values">
    <details>
      <summary>{props.text.asTable}</summary>
      <Scroll label={props.name}>
        <table>
          <thead>
            <tr>
              {props.header.map((name, index) => (
                <th key={name} scope="col" data-type={index ? 'number' : undefined}>
                  {name}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {props.rows.map(({ shown: [first, ...rest] }, index) => (
              <tr key={index}>
                <th scope="row">{first}</th>
                {rest.map((value, position) => (
                  <td key={position} data-type="number">
                    {value}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </Scroll>
    </details>
    <Download name={props.name} header={props.header} rows={props.rows.map((row) => row.raw)} text={props.text} />
  </div>
);

const extent = (values: number[]) =>
  values.reduce<[number, number]>(
    ([low, high], value) => [Math.min(low, value), Math.max(high, value)],
    [Infinity, -Infinity],
  );

/** Up to this many points, each has its dot; past it they would hide the line. */
const MAX_DOTS = 60;

const Line = ({ data, text }: { data: DatasetTimeSeries; text: DatasetVisualizationMessages }) => {
  const { points } = data;
  const [low, high] = extent(points.map((point) => point.value));
  // A count or a sum reads against zero; a mean, a minimum or a maximum has no such base.
  const additive = data.aggregation === 'count' || data.aggregation === 'sum';
  const ticks = ticksOf(additive ? Math.min(0, low) : low, additive ? Math.max(0, high) : high, data.aggregation === 'count');
  const formatTime = (time: string) => text.formatTime(time, data.interval);
  // An interval without rows has no point: each one goes at its date, so the gap shows.
  const times = points.map((point) => Date.parse(point.time));
  const [start, end] = extent(times);
  const at = (index: number) => {
    if (points.length === 1) return 0.5;
    return end > start ? (times[index]! - start) / (end - start) : index / (points.length - 1);
  };
  const first = points[0]!;
  const last = points[points.length - 1]!;
  const middle = Math.floor((points.length - 1) / 2);
  const value = data.value_column ? `${data.value_column} (${text.aggregations[data.aggregation]})` : text.countRows;
  const name = `${text.timeSeries}: ${value}`;
  return (
    <>
      <Chart
        label={name}
        ticks={ticks}
        summary={points.length > 1 ? `${value}: ${formatTime(first.time)} – ${formatTime(last.time)}` : `${value}: ${formatTime(first.time)}`}
        marks={points.map((point, index) => ({
          at: at(index),
          reads: `${formatTime(point.time)}: ${text.formatNumber(point.value)}`,
        }))}
        labels={
          points.length === 1
            ? [{ x: 0.5, label: formatTime(first.time) }]
            : [
                { x: 0, label: formatTime(first.time) },
                ...(points.length > 4 && at(middle) > 0.35 && at(middle) < 0.65
                  ? [{ x: at(middle), label: formatTime(points[middle]!.time) }]
                  : []),
                { x: 1, label: formatTime(last.time) },
              ]
        }
        text={text}
        draw={({ x, y, active }) => (
          <>
            <path
              d={points.map((point, index) => `${index ? 'L' : 'M'}${x(at(index))},${y(point.value)}`).join(' ')}
              fill="none"
              stroke="currentColor"
              strokeWidth={2}
              strokeLinejoin="round"
            />
            {points.map((point, index) =>
              points.length <= MAX_DOTS || index === active ? (
                <circle key={point.time} cx={x(at(index))} cy={y(point.value)} r={index === active ? 5 : 3} fill="currentColor" />
              ) : null,
            )}
          </>
        )}
      />
      <ChartValues
        name={name}
        header={[text.intervals[data.interval], value]}
        rows={points.map((point) => ({
          shown: [formatTime(point.time), text.formatNumber(point.value)],
          raw: [point.time, point.value],
        }))}
        text={text}
      />
    </>
  );
};

const TimeSeriesBody = (props: Body<DatasetTimeSeries, TimeSeriesSettings>) => {
  const { status, data, columns, settings, onSettingsChange: change, titleId, text } = props;
  const dates = namesOf(columns, 'date');
  const state = <Status status={status} error={props.error} onRetry={props.onRetry} stale={data !== null} text={text} />;
  if (dates.length === 0) {
    // Without an answer the columns are not known to be missing yet.
    if (status !== 'ready') return state;
    return (
      <>
        <Notice>{text.noDateColumn}</Notice>
        <ColumnsFound columns={columns} text={text} />
      </>
    );
  }
  const counting = settings.valueColumn === null;
  return (
    <>
      <fieldset aria-labelledby={titleId}>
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
            change({
              ...settings,
              valueColumn: value || null,
              // Counting a column draws what counting rows did: a value just chosen starts as its mean.
              aggregation: !value ? 'count' : counting ? 'mean' : settings.aggregation,
            })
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
      {state}
      {data ? data.points.length ? <Line data={data} text={text} /> : <Notice>{text.noPoints}</Notice> : null}
    </>
  );
};

const Bars = ({ data, text }: { data: DatasetHistogram; text: DatasetVisualizationMessages }) => {
  const { bins } = data;
  const first = bins[0]!;
  const last = bins[bins.length - 1]!;
  const range = (bin: { start: number; end: number }) => `${text.formatNumber(bin.start)} – ${text.formatNumber(bin.end)}`;
  const name = `${text.histogram}: ${data.column}`;
  return (
    <>
      <Chart
        label={name}
        ticks={ticksOf(0, Math.max(...bins.map((bin) => bin.count)), true)}
        summary={text.histogramSummary({
          count: data.count,
          outside: data.outside,
          min: data.min ?? first.start,
          max: data.max ?? last.end,
        })}
        marks={bins.map((bin, index) => ({
          at: (index + 0.5) / bins.length,
          reads: `${range(bin)}: ${text.formatNumber(bin.count)}`,
        }))}
        labels={[
          { x: 0, label: text.formatNumber(first.start) },
          { x: 0.5, label: text.formatNumber((first.start + last.end) / 2) },
          { x: 1, label: text.formatNumber(last.end) },
        ]}
        text={text}
        draw={({ x, y, active }) =>
          bins.map((bin, index) => (
            <rect
              key={index}
              x={x(index / bins.length) + 1}
              y={y(bin.count)}
              width={Math.max(1, x((index + 1) / bins.length) - x(index / bins.length) - 2)}
              height={y(0) - y(bin.count)}
              fill="currentColor"
              opacity={active === null || active === index ? 1 : 0.45}
            />
          ))
        }
      />
      <ChartValues
        name={name}
        header={[text.binStart, text.binEnd, text.binCount]}
        rows={bins.map((bin) => ({
          shown: [bin.start, bin.end, bin.count].map(text.formatNumber),
          raw: [bin.start, bin.end, bin.count],
        }))}
        text={text}
      />
    </>
  );
};

const HistogramBody = (props: Body<DatasetHistogram, HistogramSettings>) => {
  const { status, data, columns, settings, onSettingsChange: change, titleId, text } = props;
  const numbers = namesOf(columns, 'number');
  const state = <Status status={status} error={props.error} onRetry={props.onRetry} stale={data !== null} text={text} />;
  if (numbers.length === 0) {
    if (status !== 'ready') return state;
    return (
      <>
        <Notice>{text.noNumberColumn}</Notice>
        <ColumnsFound columns={columns} text={text} />
      </>
    );
  }
  return (
    <>
      <fieldset aria-labelledby={titleId}>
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
        <RangeFields value={settings} text={text} onChange={(range) => change({ ...settings, ...range })} />
      </fieldset>
      {state}
      {data ? data.bins.length && data.count ? <Bars data={data} text={text} /> : <Notice>{text.noValues}</Notice> : null}
    </>
  );
};

/**
 * One visualization of a dataset version, drawn from the server's answer and
 * with its own controls: `kind` picks the sample (first and last rows), the
 * time series or the histogram. It is controlled: the parent fetches the
 * answer for `settings` and hands it back as `data`, and each change of a
 * control comes out through `onSettingsChange`, within the server's bounds and
 * once typing pauses. A failure says `error` and offers `onRetry`, over the
 * last `data` if the parent keeps it. While the columns aren't known, pass none
 * with `status` `loading`: only a `ready` answer says that a column is missing.
 * The words follow the locale (`experts.dataset.*`); `messages` replaces them.
 */
export const DatasetVisualization = (props: DatasetVisualizationProps) => {
  const text = useDatasetText(props.messages);
  const titleId = useId();
  // A reset remounts the controls, so text typed and not yet a setting goes too.
  const [resets, setResets] = useState(0);
  const { onReset } = props;
  const className = ['experts-dataset', props.className].filter(Boolean).join(' ');
  const [title, hint] =
    props.kind === 'sample'
      ? [text.sample, text.sampleHint]
      : props.kind === 'time_series'
        ? [text.timeSeries, text.timeSeriesHint]
        : [text.histogram, text.histogramHint];
  return (
    <section className={className} aria-labelledby={titleId} aria-busy={props.status === 'loading'}>
      <header className="experts-dataset__head">
        <h3 id={titleId}>{title}</h3>
        {onReset ? (
          <button
            type="button"
            className="experts-link"
            onClick={() => {
              setResets((count) => count + 1);
              onReset();
            }}
          >
            {text.reset}
          </button>
        ) : null}
        <p className="experts-dataset__hint">{hint}</p>
      </header>
      {props.kind === 'sample' ? (
        <SampleBody key={resets} {...props} titleId={titleId} text={text} />
      ) : props.kind === 'time_series' ? (
        <TimeSeriesBody key={resets} {...props} titleId={titleId} text={text} />
      ) : (
        <HistogramBody key={resets} {...props} titleId={titleId} text={text} />
      )}
    </section>
  );
};
