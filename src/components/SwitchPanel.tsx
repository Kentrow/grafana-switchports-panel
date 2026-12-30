import React, { useMemo } from 'react';
import { css, cx } from '@emotion/css';
import { GrafanaTheme2, PanelProps } from '@grafana/data';
import { PanelDataErrorView } from '@grafana/runtime';
import { useStyles2, useTheme2 } from '@grafana/ui';
import { dataEnd } from '../data/alerts';
import { missingColourIssue } from '../layout/issues';
import { drawnBands, portSize } from '../layout/geometry';
import { highlightedRows } from '../layout/highlight';
import { drawnPorts, portKey, portsOf } from '../layout/ports';
import { stateCounts } from '../layout/summary';
import { sanitizeOptions } from '../migrations';
import { buildModel } from '../model';
import { DEFAULT_OPTIONS, SwitchPortsOptions } from '../types';
import { BAND_PADDING, Faceplate } from './Faceplate';
import { ClearHighlight } from './ClearHighlight';
import { readableFill } from './colours';
import { DeviceTitle } from './DeviceTitle';
import { IssueIndicator } from './IssueIndicator';
import { Legend } from './Legend';
import { deviceLinks, hasLinks, LinkContext } from './links';
import { labelNames, portLabel } from './portLabel';
import { PortInteractions } from './PortInteractions';
import { PortLook, portLooks } from './portLook';
import { DIMMED, Emphasis, emphasisOf } from './PortShape';
import { portTitle } from './states';
import { resolveList, variableValues } from './variables';

/** Width kept for the label of the bands, and for a vertical scrollbar. */
const LABEL_WIDTH = 32;
const SCROLLBAR = 16;

/** Colour of the value of a port without place, with the band of a port without link. */
const chipColour = ({ fill, text, band }: PortLook = {}): React.CSSProperties =>
  fill ? { background: fill, color: text } : band ? { boxShadow: `inset 0 -3px ${band}` } : {};

const chipStyle = (look: PortLook | undefined, emphasis: Emphasis | undefined): React.CSSProperties => ({
  ...chipColour(look),
  opacity: emphasis === 'dim' ? DIMMED : undefined,
});

/** Draws the front panel of each switch. */
export function SwitchPanel(props: PanelProps<SwitchPortsOptions>) {
  const { id, data, fieldConfig, options: saved, width, height, timeZone, replaceVariables } = props;
  const theme = useTheme2();
  const styles = useStyles2(getStyles);
  // Saved options may lack the newer ones, or be of a wrong shape: their defaults apply.
  const options = useMemo(() => ({ ...DEFAULT_OPTIONS, ...sanitizeOptions(saved) }), [saved]);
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
  const highlightKey = variableValues(options.highlightVariable, replaceVariables).join('\n');
  const highlighted = useMemo(
    () => highlightedRows([...ports.values()], highlightKey ? highlightKey.split('\n') : []),
    [ports, highlightKey]
  );
  const labelOf = useMemo(
    () => portLabel(options, model.table?.frame, fieldConfig.defaults),
    [options, model.table, fieldConfig.defaults]
  );
  const counts = useMemo(() => stateCounts(model.devices), [model.devices]);
  const issues = useMemo(() => [...missing.map(missingColourIssue), ...model.issues], [missing, model.issues]);
  const drawn = useMemo(
    () => model.devices.map((device) => ({ device, bands: drawnBands(device, options.portsPerGroup) })),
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

  const { table } = model;
  const links: LinkContext = { defaults: fieldConfig.defaults.links, replaceVariables, timeZone };
  const linksOf = new Map(
    model.devices.map((d) => [
      d.device,
      deviceLinks(
        table,
        portsOf(d).map((port) => port.row),
        links
      ),
    ])
  );
  const keyboard = hasLinks(table, links.defaults) ? 'button' : options.tooltip ? 'img' : undefined;
  const labelled = drawn.some(({ bands }) => bands.some((b) => b.label));
  const size = portSize(
    width - SCROLLBAR - 2 * BAND_PADDING - (labelled ? LABEL_WIDTH : 0),
    drawn.flatMap(({ bands }) => bands.map((b) => b.geometry.width)),
    options.portSize
  );
  return (
    <div className={styles.panel} style={{ width, height }} data-testid="switch-ports">
      <IssueIndicator issues={issues} />
      {highlighted && (
        <div className={styles.bar}>
          <ClearHighlight
            variable={options.highlightVariable}
            names={[...highlighted].map((row) => ports.get(row)?.port.name ?? '')}
          />
        </div>
      )}
      <PortInteractions
        ports={ports}
        looks={looks}
        table={table}
        drawn={drawn}
        deviceLinks={linksOf}
        columns={options.columns}
        cardColumns={options.cardColumns}
        defaults={fieldConfig.defaults}
        links={links}
        tooltip={options.tooltip}
      >
        {drawn.map(({ device, bands }) => (
          <section key={device.device} className={styles.device} data-testid={`device-${device.device}`}>
            <DeviceTitle device={device} links={linksOf.get(device.device) ?? []} showSummary={options.showSummary} />
            {bands.map((band, i) => (
              <div key={i} className={styles.band}>
                {band.label && (
                  <span className={styles.bandLabel} data-testid="band-label">
                    {band.label}
                  </span>
                )}
                <Faceplate
                  drawn={band}
                  size={size}
                  looks={looks}
                  titled={!options.tooltip}
                  highlighted={highlighted}
                  keyboard={keyboard}
                  labelOf={labelOf}
                  label={[device.device, band.label].filter(Boolean).join(' ') || 'Switch'}
                />
              </div>
            ))}
            {device.unplaced.length > 0 && (
              <div className={styles.unplaced} data-testid="unplaced">
                <span className={styles.unplacedTitle}>Unplaced</span>
                {device.unplaced.map((port) => (
                  <span
                    key={portKey(port)}
                    className={cx(
                      styles.chip,
                      styles[port.state],
                      emphasisOf(port, highlighted) === 'highlight' && styles.highlighted
                    )}
                    tabIndex={keyboard && -1}
                    role={keyboard ?? 'img'}
                    aria-label={portTitle(port, [], looks.get(port))}
                    title={options.tooltip ? undefined : portTitle(port, [], looks.get(port))}
                    data-row={port.row}
                    data-emphasis={emphasisOf(port, highlighted)}
                    style={chipStyle(looks.get(port), emphasisOf(port, highlighted))}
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
  bar: css({ marginBottom: theme.spacing(0.5) }),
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
  highlighted: css({ outline: `2px solid ${theme.colors.primary.main}` }),
  // The states of the ports without place, with the signs of the drawing.
  up: css({
    background: theme.colors.success.main,
    borderColor: theme.colors.success.main,
    color: theme.colors.success.contrastText,
  }),
  down: '',
  disabled: css({ background: theme.colors.action.disabledBackground, textDecoration: 'line-through' }),
  fault: css({
    background: readableFill(theme.colors.error),
    borderColor: readableFill(theme.colors.error),
    color: theme.colors.error.contrastText,
    '&::before': { content: '"! "' },
  }),
  expected: css({ border: `2px solid ${theme.colors.error.main}` }),
  absent: css({ borderStyle: 'dotted' }),
  unknown: css({ borderStyle: 'dashed' }),
});
