import React, { memo } from 'react';
import { css } from '@emotion/css';
import { GrafanaTheme2 } from '@grafana/data';
import { useStyles2 } from '@grafana/ui';
import { BandGeometry } from '../layout/geometry';
import { Band, Block, Port, Slot } from '../types';

/** Space around the ports of a band, in pixels. */
export const BAND_PADDING = 6;
/** Space between two ports, in pixels. */
const GAP = 2;

type Styles = ReturnType<typeof getStyles>;

interface Box {
  x: number;
  y: number;
  width: number;
  height: number;
}

const titleOf = (port: Port, shared: Port[] = []) =>
  shared.length > 0 ? `${port.name} (same place: ${shared.map((p) => p.name).join(', ')})` : port.name;

interface PortShapeProps {
  port: Port;
  shared?: Port[];
  box: Box;
  /** Left out when there is no room for it. */
  label?: string;
  cage: boolean;
  styles: Styles;
}

const PortShape = ({ port, shared, box, label, cage, styles }: PortShapeProps) => (
  <g data-testid={`port-${port.name}`} data-port={port.name}>
    <title>{titleOf(port, shared)}</title>
    <rect {...box} rx={cage ? 0 : 3} className={cage ? styles.cage : styles.copper} />
    {label !== undefined && (
      <text
        x={box.x + box.width / 2}
        y={box.y + box.height / 2}
        className={styles.number}
        // Three digits still fit in the port.
        fontSize={Math.min(12, box.width * (label.length > 2 ? 0.45 : 0.55))}
      >
        {label}
      </text>
    )}
  </g>
);

/** Boxes of the lanes in their cage: side by side up to two, else on two rows. */
function laneBoxes(count: number, { x, y, width, height }: Box): Box[] {
  const rows = count > 2 ? 2 : 1;
  const columns = Math.ceil(count / rows);
  const w = (width - (columns - 1) * GAP) / columns;
  const h = (height - (rows - 1) * GAP) / rows;
  return Array.from({ length: count }, (_, i) => ({
    x: x + (i % columns) * (w + GAP),
    y: y + Math.floor(i / columns) * (h + GAP),
    width: w,
    height: h,
  }));
}

const SlotShape = ({ slot, box, cage, styles }: { slot: Slot; box: Box; cage: boolean; styles: Styles }) => {
  if (slot.kind === 'empty') {
    return <rect {...box} rx={cage ? 0 : 3} className={styles.empty} data-empty={slot.number} />;
  }
  if (slot.kind === 'port') {
    const { port, shared, number } = slot;
    return <PortShape port={port} shared={shared} box={box} label={String(number)} cage={cage} styles={styles} />;
  }
  const boxes = laneBoxes(slot.lanes.length, box);
  return (
    <g data-lanes={slot.number}>
      {slot.lanes.map((port, i) =>
        port ? (
          <PortShape key={i} port={port} shared={slot.shared} box={boxes[i]} cage styles={styles} />
        ) : (
          <rect key={i} {...boxes[i]} className={styles.empty} />
        )
      )}
    </g>
  );
};

interface FaceplateProps {
  band: Band;
  geometry: BandGeometry;
  /** Side of a port, in pixels. */
  size: number;
  /** Drawn on the left. */
  management: Port[];
  /** Read by the screen readers. */
  label: string;
}

/** Rows of a band: those of its highest block. */
export const bandRows = (band: Band) => Math.max(1, ...band.blocks.map((b) => b.rows));

/** One band of a switch: the management ports, the main block and the cages. It places nothing itself. */
export const Faceplate = memo(function Faceplate({ band, geometry, size, management, label }: FaceplateProps) {
  const styles = useStyles2(getStyles);
  const rows = bandRows(band);
  const width = geometry.width * size + 2 * BAND_PADDING;
  const height = rows * size + 2 * BAND_PADDING;
  const box = (x: number, row: number): Box => ({
    x: BAND_PADDING + x * size + GAP / 2,
    y: BAND_PADDING + row * size + GAP / 2,
    width: size - GAP,
    height: size - GAP,
  });
  const drawBlock = (block: Block, i: number) => {
    const { x, columnX } = geometry.blocks[i];
    return block.slots.map((slot) => (
      <SlotShape
        key={`${i}-${slot.column}-${slot.row}`}
        slot={slot}
        box={box(x + columnX(slot.column), slot.row)}
        cage={block.media === 'cage'}
        styles={styles}
      />
    ));
  };
  return (
    <svg
      width={width}
      height={height}
      role="group"
      aria-label={label}
      data-testid="band"
      data-member={band.member}
      data-module={band.module}
    >
      <rect x={0.5} y={0.5} width={width - 1} height={height - 1} rx={4} className={styles.plate} />
      {management.map((port, i) => (
        <PortShape
          key={port.name}
          port={port}
          box={box(Math.floor(i / rows), i % rows)}
          label="M"
          cage={false}
          styles={styles}
        />
      ))}
      {band.blocks.map(drawBlock)}
    </svg>
  );
});

const getStyles = (theme: GrafanaTheme2) => ({
  plate: css({ fill: theme.colors.background.secondary, stroke: theme.colors.border.weak }),
  copper: css({ fill: theme.colors.background.primary, stroke: theme.colors.border.strong }),
  cage: css({ fill: theme.colors.background.canvas, stroke: theme.colors.text.secondary }),
  empty: css({ fill: 'none', stroke: theme.colors.border.weak }),
  number: css({
    fill: theme.colors.text.primary,
    textAnchor: 'middle',
    dominantBaseline: 'central',
    pointerEvents: 'none',
  }),
});
