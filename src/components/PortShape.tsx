import React, { memo } from 'react';
import { css, cx } from '@emotion/css';
import { GrafanaTheme2 } from '@grafana/data';
import { Alert, PoeState, Port, PortState } from '../types';
import { readableFill } from './colours';
import { labelFontSize } from './portLabel';
import { PortLook } from './portLook';
import { placeAlerts, portTitle } from './states';

export type PortStyles = ReturnType<typeof getPortStyles>;

export interface Box {
  x: number;
  y: number;
  width: number;
  height: number;
}

/** While some ports are highlighted, the others are dimmed. */
export type Emphasis = 'highlight' | 'dim';

/** What a port is for the keyboard: a button when it has links, an image that shows its card, or nothing. */
export type KeyboardRole = 'button' | 'img';

export const emphasisOf = (port: Port, highlighted: Set<number> | undefined): Emphasis | undefined =>
  highlighted && (highlighted.has(port.row) ? 'highlight' : 'dim');

/** Opacity of a dimmed port: it leaves the place and the state readable. */
export const DIMMED = 0.3;

/** Written on a management port, which has no number. */
export const MANAGEMENT_LABEL = 'M';

interface PortShapeProps {
  port: Port;
  shared?: Port[];
  box: Box;
  /** Left out when there is no room for it. */
  label: string;
  cage: boolean;
  look?: PortLook;
  /** Tooltip of the browser, when there is no card. */
  titled: boolean;
  emphasis?: Emphasis;
  keyboard?: KeyboardRole;
  styles: PortStyles;
}

/** Colour of the value of a port without link, along its bottom. */
const Band = ({ color, box: { x, y, width, height } }: { color: string; box: Box }) => {
  const thickness = Math.max(2, height * 0.16);
  const place = { x: x + 1.5, y: y + height - thickness - 1.5, width: width - 3, height: thickness };
  return <rect data-mark="band" {...place} style={{ fill: color }} pointerEvents="none" />;
};

interface MarkProps {
  state: PortState;
  box: Box;
  styles: PortStyles;
}

/** Drawn over the port, for the states that the outline does not tell: a colour is never the only sign. */
export const Mark = ({ state, box: { x, y, width, height }, styles }: MarkProps) => {
  switch (state) {
    case 'disabled':
      return <line data-mark="bar" x1={x} y1={y + height} x2={x + width} y2={y} className={styles.bar} />;
    case 'fault': {
      const side = Math.min(width, height) * 0.4;
      const path = `M${x},${y}h${side}l${-side},${side}z`;
      return <path data-mark="corner" d={path} className={styles.corner} />;
    }
    default:
      return null;
  }
};

/** The states that have a mark. */
const isMarked = (state: PortState) => state === 'disabled' || state === 'fault';

/** Side under which a port has no room for the number of its alerts, in pixels. */
const COUNT_SIZE = 18;

interface BadgeProps extends Pick<PortShapeProps, 'port' | 'box' | 'emphasis' | 'styles'> {
  alerts: Alert[];
}

/** Active alerts of a port: their number, or a dot on a small one. */
const AlertBadge = ({ port, alerts, box, emphasis, styles }: BadgeProps) => {
  const critical = alerts.some((alert) => alert.critical);
  const side = Math.min(box.width, box.height);
  const counted = side >= COUNT_SIZE;
  const r = counted ? Math.min(7, side * 0.27) : Math.max(2, side * 0.2);
  const [cx, cy] = [box.x + box.width - r + 1, box.y + r - 1];
  return (
    <g
      data-mark="alert"
      data-alerts-of={port.name}
      data-critical={critical}
      opacity={emphasis === 'dim' ? DIMMED : undefined}
      pointerEvents="none"
      // The name of the port says it in words.
      aria-hidden
    >
      <circle {...{ cx, cy, r }} className={critical ? styles.critical : styles.warning} />
      {counted && (
        <text x={cx} y={cy} fontSize={r * 1.6} className={critical ? styles.criticalCount : styles.warningCount}>
          {alerts.length > 9 ? '9+' : alerts.length}
        </text>
      )}
    </g>
  );
};

/** PoE at the bottom left: a bolt when the port delivers power, on a disc and struck through when it is in fault. */
const Bolt = ({ poe, box, color, styles }: { poe: PoeState; box: Box; color?: string; styles: PortStyles }) => {
  const side = Math.min(box.width, box.height);
  const [w, h] = [side * 0.24, side * 0.42];
  const disc = h * 0.55;
  // The disc is wider than the bolt, and stays in the port.
  const inset = poe === 'fault' ? disc - w / 2 : 0;
  const [x, y] = [box.x + 1.5 + inset, box.y + box.height - h - 1.5 - (inset && disc - h / 2)];
  const bolt = `M${x + w * 0.65},${y}L${x},${y + h * 0.58}h${w * 0.45}L${x + w * 0.35},${y + h}L${x + w},${y + h * 0.42}h${-w * 0.45}z`;
  return (
    <g data-mark="poe" data-poe={poe} pointerEvents="none">
      {poe === 'fault' && <circle cx={x + w / 2} cy={y + h / 2} r={disc} className={styles.boltDisc} />}
      <path d={bolt} className={poe === 'fault' ? styles.boltFault : styles.bolt} style={{ fill: color }} />
      {poe === 'fault' && <line x1={x - 1} y1={y} x2={x + w + 1} y2={y + h} className={styles.boltStrike} />}
    </g>
  );
};

/** Around the port and not over its outline, which tells the state. */
const Ring = ({ box: { x, y, width, height }, styles }: { box: Box; styles: PortStyles }) => (
  <rect
    data-mark="highlight"
    {...{ x: x - 1, y: y - 1, width: width + 2, height: height + 2 }}
    rx={2}
    className={styles.ring}
  />
);

/** The same drawing: the box is made anew on each render, the rest comes from the data. */
function isSame(before: PortShapeProps, after: PortShapeProps): boolean {
  // New data: every port is another one.
  if (before.port !== after.port) {
    return false;
  }
  const [a, b] = [before.box, after.box];
  const keys = Object.keys(after) as Array<keyof PortShapeProps>;
  return (
    a.x === b.x &&
    a.y === b.y &&
    a.width === b.width &&
    a.height === b.height &&
    keys.length === Object.keys(before).length &&
    keys.every((key) => key === 'box' || before[key] === after[key])
  );
}

/** One port. A change of highlight draws again only those whose emphasis changes. */
export const PortShape = memo(function PortShape(props: PortShapeProps) {
  const { port, shared, box, label, cage, look = {}, titled, emphasis, keyboard, styles } = props;
  const alerts = placeAlerts(port, shared);
  const title = portTitle(port, shared, look, label === MANAGEMENT_LABEL ? '' : label);
  const fontSize = labelFontSize(label, box.width);
  const shape = (
    <g
      // The panel makes one port the tab stop, and moves the focus with the arrow keys.
      tabIndex={keyboard && -1}
      role={keyboard ?? 'img'}
      aria-label={title}
      data-testid={`port-${port.name}`}
      data-port={port.name}
      data-row={port.row}
      data-state={port.state}
      data-emphasis={emphasis}
      opacity={emphasis === 'dim' ? DIMMED : undefined}
    >
      {titled && <title>{title}</title>}
      <rect
        {...box}
        rx={cage ? 0 : 3}
        className={styles.outlines[cage ? 'cage' : 'copper'][port.state]}
        // The outline still tells a port that nothing monitors.
        style={look.fill ? { fill: look.fill, stroke: port.state === 'up' ? look.fill : undefined } : undefined}
      />
      {look.band && <Band color={look.band} box={box} />}
      {isMarked(port.state) && <Mark state={port.state} box={box} styles={styles} />}
      {/* Under the number, which has to stay readable. */}
      {port.poe && (
        <Bolt poe={port.poe} box={box} color={port.poe === 'fault' ? undefined : look.text} styles={styles} />
      )}
      {fontSize > 0 && (
        <text
          x={box.x + box.width / 2}
          y={box.y + box.height / 2}
          className={styles.numbers[port.state]}
          style={look.text ? { fill: look.text } : undefined}
          fontSize={fontSize}
        >
          {label}
        </text>
      )}
      {emphasis === 'highlight' && <Ring box={box} styles={styles} />}
    </g>
  );
  if (alerts.length === 0) {
    return shape;
  }
  // Beside the port and not in it: its number is not a part of the name that the port shows.
  return (
    <>
      {shape}
      <AlertBadge {...{ port, alerts, box, emphasis, styles }} />
    </>
  );
}, isSame);

const count = { textAnchor: 'middle', dominantBaseline: 'central', fontWeight: 'bold' } as const;

const getBaseStyles = (theme: GrafanaTheme2) => ({
  copper: css({ fill: theme.colors.background.primary, stroke: theme.colors.border.strong }),
  cage: css({ fill: theme.colors.background.canvas, stroke: theme.colors.text.secondary }),
  up: css({ fill: theme.colors.success.main, stroke: theme.colors.success.main }),
  // In the legend, an active port when the colours are those of the values.
  coloured: css({ fill: theme.colors.text.secondary, stroke: theme.colors.text.secondary }),
  // A free port is normal: it keeps its neutral outline.
  down: '',
  disabled: css({ fill: theme.colors.action.disabledBackground, stroke: theme.colors.border.medium }),
  fault: css({ fill: readableFill(theme.colors.error), stroke: readableFill(theme.colors.error) }),
  expected: css({ stroke: theme.colors.error.main, strokeWidth: 2 }),
  absent: css({ fill: 'none', stroke: theme.colors.border.strong, strokeDasharray: '1 2' }),
  unknown: css({ fill: 'none', stroke: theme.colors.text.secondary, strokeDasharray: '4 2' }),
  bar: css({ stroke: theme.colors.text.secondary, pointerEvents: 'none' }),
  warning: css({ fill: theme.colors.warning.main, stroke: theme.colors.background.secondary }),
  critical: css({ fill: readableFill(theme.colors.error), stroke: theme.colors.background.secondary }),
  warningCount: css({ ...count, fill: theme.colors.warning.contrastText }),
  criticalCount: css({ ...count, fill: theme.colors.error.contrastText }),
  bolt: css({ fill: theme.colors.text.primary }),
  boltDisc: css({ fill: theme.colors.background.primary }),
  boltFault: css({ fill: theme.colors.error.main }),
  boltStrike: css({ stroke: theme.colors.error.main }),
  corner: css({ fill: theme.colors.error.contrastText, pointerEvents: 'none' }),
  ring: css({ fill: 'none', stroke: theme.colors.primary.main, strokeWidth: 2, pointerEvents: 'none' }),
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

const STATES: PortState[] = ['up', 'down', 'disabled', 'fault', 'expected', 'absent', 'unknown'];

const byState = (classOf: (state: PortState) => string) =>
  Object.fromEntries(STATES.map((state) => [state, classOf(state)])) as Record<PortState, string>;

/** The classes of a port are combined once per theme, and not for each port. */
export const getPortStyles = (theme: GrafanaTheme2) => {
  const base = getBaseStyles(theme);
  return {
    ...base,
    outlines: {
      copper: byState((state) => cx(base.copper, base[state])),
      cage: byState((state) => cx(base.cage, base[state])),
    },
    // On a filled port, or over the bar of a disabled one.
    numbers: byState((state) =>
      cx(base.number, (state === 'up' || state === 'fault' || state === 'disabled') && base[`${state}Number`])
    ),
  };
};
