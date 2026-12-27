import React, { useMemo } from 'react';
import { css, cx } from '@emotion/css';
import { GrafanaTheme2, PanelProps } from '@grafana/data';
import { PanelDataErrorView } from '@grafana/runtime';
import { useStyles2, useTheme2 } from '@grafana/ui';
import { dataEnd } from '../data/alerts';
import { missingColourIssue } from '../layout/issues';
import { bandGeometry, bandLabels, portSize } from '../layout/geometry';
import { drawnPorts, portsOf } from '../layout/ports';
import { stateCounts } from '../layout/summary';
import { buildModel } from '../model';
import { Band, DEFAULT_OPTIONS, DeviceLayout, SwitchPortsOptions } from '../types';
import { BAND_PADDING, bandRows, Faceplate } from './Faceplate';
import { DeviceTitle } from './DeviceTitle';
import { IssueIndicator } from './IssueIndicator';
import { Legend } from './Legend';
import { labelNames, portLabel } from './portLabel';
import { PortInteractions } from './PortInteractions';
import { PortLook, portLooks } from './portLook';
import { portTitle } from './states';
import { resolveList } from './variables';

/** Width kept for the label of the bands, and for a vertical scrollbar. */
const LABEL_WIDTH = 32;
const SCROLLBAR = 16;

/** Bands of a device. The management ports need one, even alone. */
const bandsOf = ({ bands, management }: DeviceLayout): Band[] =>
  bands.length === 0 && management.length > 0 ? [{ blocks: [] }] : bands;

/** Colour of the value of a port without place, with the band of a port without link. */
const chipColour = ({ fill, text, band }: PortLook = {}): React.CSSProperties =>
  fill ? { background: fill, color: text } : band ? { boxShadow: `inset 0 -3px ${band}` } : {};

/** Draws the front panel of each switch. */
export function SwitchPanel(props: PanelProps<SwitchPortsOptions>) {
  const { id, data, fieldConfig, options: saved, width, height, timeZone, replaceVariables } = props;
  const theme = useTheme2();
  const styles = useStyles2(getStyles);
  const options = useMemo(() => ({ ...DEFAULT_OPTIONS, ...saved }), [saved]);
  // The alerts that ended before the end of the range are not active.
  const end = dataEnd(data);
  // Resolved from variables on each render, and compared as a string, so that the looks are only computed on a change.
  const colourKey = resolveList(options.valueFields, replaceVariables).join('\n');
  const devicesKey = resolveList(options.devices, replaceVariables).join('\n');
  const model = useMemo(() => {
    const extraLabels = [...options.cardColumns, ...labelNames(options), ...colourKey.split('\n')];
    const devices = devicesKey ? devicesKey.split('\n') : [];
    return buildModel(data.series, { ...options, devices, extraLabels }, end);
  }, [data.series, options, colourKey, devicesKey, end]);
  const { looks, keys, missing } = useMemo(() => {
    const valueFields = colourKey ? colourKey.split('\n') : [];
    const ports = model.devices.flatMap(portsOf);
    return portLooks(ports, model.table?.frame, { valueFields, columns: options.columns }, theme, timeZone);
  }, [model, colourKey, options.columns, theme, timeZone]);
  const ports = useMemo(
    () => new Map(model.devices.flatMap(drawnPorts).map((drawnPort) => [drawnPort.port.row, drawnPort])),
    [model.devices]
  );
  const labelOf = useMemo(
    () => portLabel(options, model.table?.frame, fieldConfig.defaults),
    [options, model.table, fieldConfig.defaults]
  );
  const counts = useMemo(() => stateCounts(model.devices), [model.devices]);
  const issues = useMemo(() => [...missing.map(missingColourIssue), ...model.issues], [missing, model.issues]);
  const drawn = useMemo(
    () =>
      model.devices.map((layout) => {
        const bands = bandsOf(layout);
        const labels = bandLabels(bands);
        // Kept on every band, so that the ports of the members stay one above the other.
        const managementColumns = bands.length > 0 ? Math.ceil(layout.management.length / bandRows(bands[0])) : 0;
        return {
          layout,
          bands: bands.map((band, i) => ({
            band,
            management: i === 0 ? layout.management : [],
            label: labels[i],
            geometry: bandGeometry(band, options.portsPerGroup, managementColumns),
          })),
        };
      }),
    [model.devices, options.portsPerGroup]
  );

  if (data.series.every((frame) => frame.length === 0)) {
    return <PanelDataErrorView panelId={id} fieldConfig={fieldConfig} data={data} />;
  }
  // No table of ports, or none of the switches that the options choose.
  if (!model.table || model.devices.length === 0) {
    return (
      <div className={styles.message} data-testid="switch-empty">
        {model.issues.map((issue) => issue.message).join(' ')}
      </div>
    );
  }

  const labelled = drawn.some(({ bands }) => bands.some((b) => b.label));
  const size = portSize(
    width - SCROLLBAR - 2 * BAND_PADDING - (labelled ? LABEL_WIDTH : 0),
    drawn.flatMap(({ bands }) => bands.map((b) => b.geometry.width)),
    options.portSize
  );
  return (
    <div className={styles.panel} style={{ width, height }} data-testid="switch-ports">
      <IssueIndicator issues={issues} />
      <PortInteractions
        ports={ports}
        looks={looks}
        table={model.table}
        columns={options.columns}
        cardColumns={options.cardColumns}
        defaults={fieldConfig.defaults}
        links={{ defaults: fieldConfig.defaults.links, replaceVariables, timeZone }}
        tooltip={options.tooltip}
        width={width}
        height={height}
      >
        {drawn.map(({ layout, bands }) => (
          <section key={layout.device} className={styles.device} data-testid={`device-${layout.device}`}>
            <DeviceTitle device={layout} showSummary={options.showSummary} />
            {bands.map(({ band, management, label, geometry }, i) => (
              <div key={i} className={styles.band}>
                {label && (
                  <span className={styles.bandLabel} data-testid="band-label">
                    {label}
                  </span>
                )}
                <Faceplate
                  band={band}
                  geometry={geometry}
                  size={size}
                  management={management}
                  looks={looks}
                  titled={!options.tooltip}
                  labelOf={labelOf}
                  label={[layout.device, label].filter(Boolean).join(' ') || 'Switch'}
                />
              </div>
            ))}
            {layout.unplaced.length > 0 && (
              <div className={styles.unplaced} data-testid="unplaced">
                <span className={styles.unplacedTitle}>Unplaced</span>
                {layout.unplaced.map((port) => (
                  <span
                    key={port.name}
                    className={cx(styles.chip, styles[port.state])}
                    role="img"
                    aria-label={portTitle(port)}
                    title={options.tooltip ? undefined : portTitle(port)}
                    data-row={port.row}
                    style={chipColour(looks.get(port))}
                    data-testid={`port-${port.name}`}
                    data-port={port.name}
                    data-state={port.state}
                  >
                    {port.name}
                  </span>
                ))}
              </div>
            )}
          </section>
        ))}
      </PortInteractions>
      {options.showLegend && <Legend counts={counts} keys={keys} />}
    </div>
  );
}

const getStyles = (theme: GrafanaTheme2) => ({
  panel: css({ position: 'relative', display: 'flex', flexDirection: 'column' }),
  message: css({ color: theme.colors.text.secondary, padding: theme.spacing(1) }),
  device: css({ marginBottom: theme.spacing(2) }),
  band: css({ display: 'flex', alignItems: 'center', marginBottom: theme.spacing(0.5) }),
  bandLabel: css({
    flex: 'none',
    width: LABEL_WIDTH,
    color: theme.colors.text.secondary,
    fontSize: theme.typography.pxToRem(12),
    textAlign: 'center',
  }),
  unplaced: css({ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: theme.spacing(0.5) }),
  unplacedTitle: css({ color: theme.colors.text.secondary, fontSize: theme.typography.pxToRem(12) }),
  chip: css({
    padding: theme.spacing(0.25, 0.75),
    border: `1px solid ${theme.colors.border.strong}`,
    borderRadius: theme.shape.radius.default,
    fontSize: theme.typography.pxToRem(12),
  }),
  // The states of the ports without place, with the signs of the drawing.
  up: css({
    background: theme.colors.success.main,
    borderColor: theme.colors.success.main,
    color: theme.colors.success.contrastText,
  }),
  down: '',
  disabled: css({ background: theme.colors.action.disabledBackground, textDecoration: 'line-through' }),
  fault: css({
    background: theme.colors.error.main,
    borderColor: theme.colors.error.main,
    color: theme.colors.error.contrastText,
    '&::before': { content: '"! "' },
  }),
  expected: css({ border: `2px solid ${theme.colors.error.main}` }),
  absent: css({ borderStyle: 'dotted' }),
  unknown: css({ borderStyle: 'dashed' }),
});
