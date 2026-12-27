import { DataFrame, Field, FieldType, Labels, toDataFrame } from '@grafana/data';

interface SeriesOptions {
  refId?: string;
  /** Epoch ms of the points; one point at 0 by default. */
  times?: number[];
  /** Name of the field: the metric by default, Value for the result of a calculation. */
  name?: string;
  config?: Field['config'];
}

/** One labelled series as Prometheus gives it to the panel: a frame of its own, with its metric in __name__. */
export function series(
  metric: string | undefined,
  labels: Labels,
  values: unknown,
  { refId = 'A', times = [0], name = metric ?? 'Value', config = {} }: SeriesOptions = {}
): DataFrame {
  return toDataFrame({
    refId,
    fields: [
      { name: 'Time', type: FieldType.time, values: times },
      {
        name,
        type: typeof [values].flat()[0] === 'string' ? FieldType.string : FieldType.number,
        labels: metric ? { __name__: metric, ...labels } : labels,
        values: [values].flat(),
        config,
      },
    ],
  });
}
