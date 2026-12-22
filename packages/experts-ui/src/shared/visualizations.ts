/** The wire shapes of a dataset version's visualizations (`/visualizations/*`), read by the browser. */

export type DatasetColumnType = 'date' | 'number' | 'text';

export type DatasetColumn = {
  name: string;
  type: DatasetColumnType;
};

/** `null` where the value is empty. */
export type DatasetCell = string | number | null;

/** The first `limit` rows and the last `tail` rows, in the file's order. */
export type DatasetSample = {
  columns: DatasetColumn[];
  rows: DatasetCell[][];
  tail: DatasetCell[][];
  /** How many rows the version has in all. */
  total: number;
};

export const DATASET_TIME_SERIES_INTERVALS = ['day', 'week', 'month', 'year'] as const;
export type DatasetTimeSeriesInterval = (typeof DATASET_TIME_SERIES_INTERVALS)[number];

export const DATASET_TIME_SERIES_AGGREGATIONS = ['count', 'sum', 'mean', 'min', 'max'] as const;
export type DatasetTimeSeriesAggregation = (typeof DATASET_TIME_SERIES_AGGREGATIONS)[number];

export type DatasetTimeSeriesPoint = {
  /** The first day of the interval, `YYYY-MM-DD`. */
  time: string;
  value: number;
};

export type DatasetTimeSeries = {
  time_column: string;
  value_column: string | null;
  interval: DatasetTimeSeriesInterval;
  aggregation: DatasetTimeSeriesAggregation;
  points: DatasetTimeSeriesPoint[];
};

export type DatasetHistogramBin = {
  start: number;
  end: number;
  count: number;
};

export type DatasetHistogram = {
  column: string;
  /** Values inside the range, in the bins. */
  count: number;
  /** Values outside the range, left out of the bins. */
  outside: number;
  /** The range the bins cover: the one asked, or the column's own. */
  min: number | null;
  max: number | null;
  bins: DatasetHistogramBin[];
};
