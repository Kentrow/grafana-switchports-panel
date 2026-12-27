import React, { useMemo } from 'react';
import { css, cx } from '@emotion/css';
import { GrafanaTheme2, PanelProps } from '@grafana/data';
import { PanelDataErrorView } from '@grafana/runtime';
import { useStyles2 } from '@grafana/ui';
import { bandGeometry, bandLabels, portSize } from '../layout/geometry';
import { buildModel } from '../model';
import { Band, DEFAULT_OPTIONS, DeviceLayout, SwitchPortsOptions } from '../types';
import { BAND_PADDING, bandRows, Faceplate } from './Faceplate';
import { IssueIndicator } from './IssueIndicator';
import { portTitle } from './states';

/** Width kept for the label of the bands, and for a vertical scrollbar. */
const LABEL_WIDTH = 32;
const SCROLLBAR = 16;

/** Bands of a device. The management ports need one, even alone. */
const bandsOf = ({ bands, management }: DeviceLayout): Band[] =>
  bands.length === 0 && management.length > 0 ? [{ blocks: [] }] : bands;

/** Draws the front panel of each switch. */
export function SwitchPanel({ id, data, fieldConfig, options: saved, width, height }: PanelProps<SwitchPortsOptions>) {
  const styles = useStyles2(getStyles);
  const options = useMemo(() => ({ ...DEFAULT_OPTIONS, ...saved }), [saved]);
  const model = useMemo(() => buildModel(data.series, options), [data.series, options]);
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
  if (!model.portsFrame) {
    return (
      <div className={styles.message} data-testid="switch-empty">
        {model.issues.map((issue) => issue.message).join(' ')}
      </div>
    );
  }

  const labelled = drawn.some(({ bands }) => bands.some((b) => b.label));
  const size = portSize(
    width - SCROLLBAR - 2 * BAND_PADDING - (labelled ? LABEL_WIDTH : 0),
    drawn.flatMap(({ bands }) => bands.map((b) => b.geometry.width))
  );
  return (
    <div className={styles.panel} style={{ width, height }} data-testid="switch-ports">
      <IssueIndicator issues={model.issues} />
      <div className={styles.scroll}>
        {drawn.map(({ layout, bands }) => (
          <section key={layout.device} className={styles.device} data-testid={`device-${layout.device}`}>
            {layout.device && <h6 className={styles.title}>{layout.device}</h6>}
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
                    title={portTitle(port)}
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
      </div>
    </div>
  );
}

const getStyles = (theme: GrafanaTheme2) => ({
  panel: css({ position: 'relative' }),
  scroll: css({ width: '100%', height: '100%', overflow: 'auto' }),
  message: css({ color: theme.colors.text.secondary, padding: theme.spacing(1) }),
  device: css({ marginBottom: theme.spacing(2) }),
  title: css({ margin: theme.spacing(0, 0, 0.5), fontSize: theme.typography.pxToRem(14) }),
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
