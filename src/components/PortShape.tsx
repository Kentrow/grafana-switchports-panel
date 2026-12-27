import React from 'react';
import { css, cx } from '@emotion/css';
import { GrafanaTheme2 } from '@grafana/data';
import { Port, PortState } from '../types';
import { PortLook } from './portLook';
import { portTitle } from './states';

export type PortStyles = ReturnType<typeof getPortStyles>;

export interface Box {
  x: number;
  y: number;
  width: number;
  height: number;
}

interface PortShapeProps {
  port: Port;
  shared?: Port[];
  box: Box;
  /** Left out when there is no room for it. */
  label?: string;
  cage: boolean;
  look?: PortLook;
  styles: PortStyles;
}

/** Colour of the value of a port without link, along its bottom. */
const Band = ({ color, box: { x, y, width, height } }: { color: string; box: Box }) => {
  const thickness = Math.max(2, height * 0.16);
  const place = { x: x + 1.5, y: y + height - thickness - 1.5, width: width - 3, height: thickness };
  return <rect data-mark="band" {...place} style={{ fill: color }} pointerEvents="none" />;
};

/** Drawn over the port, for the states that the outline does not tell: a colour is never the only sign. */
const Mark = ({ port, box: { x, y, width, height }, styles }: Pick<PortShapeProps, 'port' | 'box' | 'styles'>) => {
  switch (port.state) {
    case 'disabled':
      return <line data-mark="bar" x1={x} y1={y + height} x2={x + width} y2={y} className={styles.bar} />;
    case 'fault': {
      const side = Math.min(width, height) * 0.4;
      const path = `M${x + width - side},${y}h${side}v${side}z`;
      return <path data-mark="corner" d={path} className={styles.corner} />;
    }
    default:
      return null;
  }
};

/** Number on a filled port, or over the bar of a disabled one. */
const numberStyle = (state: PortState, styles: PortStyles) =>
  state === 'up' || state === 'fault' || state === 'disabled' ? styles[`${state}Number`] : undefined;

export const PortShape = ({ port, shared, box, label, cage, look = {}, styles }: PortShapeProps) => (
  <g data-testid={`port-${port.name}`} data-port={port.name} data-state={port.state}>
    <title>{portTitle(port, shared)}</title>
    <rect
      {...box}
      rx={cage ? 0 : 3}
      className={cx(cage ? styles.cage : styles.copper, styles[port.state])}
      // The outline still tells a port that nothing monitors.
      style={look.fill ? { fill: look.fill, stroke: port.state === 'up' ? look.fill : undefined } : undefined}
    />
    {look.band && <Band color={look.band} box={box} />}
    <Mark port={port} box={box} styles={styles} />
    {label !== undefined && (
      <text
        x={box.x + box.width / 2}
        y={box.y + box.height / 2}
        className={cx(styles.number, numberStyle(port.state, styles))}
        style={look.text ? { fill: look.text } : undefined}
        // Three digits still fit in the port.
        fontSize={Math.min(12, box.width * (label.length > 2 ? 0.45 : 0.55))}
      >
        {label}
      </text>
    )}
  </g>
);

export const getPortStyles = (theme: GrafanaTheme2) => ({
  copper: css({ fill: theme.colors.background.primary, stroke: theme.colors.border.strong }),
  cage: css({ fill: theme.colors.background.canvas, stroke: theme.colors.text.secondary }),
  up: css({ fill: theme.colors.success.main, stroke: theme.colors.success.main }),
  // A free port is normal: it keeps its neutral outline.
  down: '',
  disabled: css({ fill: theme.colors.action.disabledBackground, stroke: theme.colors.border.medium }),
  fault: css({ fill: theme.colors.error.main, stroke: theme.colors.error.main }),
  expected: css({ stroke: theme.colors.error.main, strokeWidth: 2 }),
  absent: css({ fill: 'none', stroke: theme.colors.border.strong, strokeDasharray: '1 2' }),
  unknown: css({ fill: 'none', stroke: theme.colors.text.secondary, strokeDasharray: '4 2' }),
  bar: css({ stroke: theme.colors.text.secondary, pointerEvents: 'none' }),
  corner: css({ fill: theme.colors.error.contrastText, pointerEvents: 'none' }),
  number: css({
    fill: theme.colors.text.primary,
    textAnchor: 'middle',
    dominantBaseline: 'central',
    pointerEvents: 'none',
  }),
  upNumber: css({ fill: theme.colors.success.contrastText }),
  faultNumber: css({ fill: theme.colors.error.contrastText }),
  // A halo, so that the bar does not cross the number.
  disabledNumber: css({ stroke: theme.colors.background.secondary, strokeWidth: '0.25em', paintOrder: 'stroke' }),
});
