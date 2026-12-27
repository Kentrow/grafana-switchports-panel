import React, { memo } from 'react';
import { css } from '@emotion/css';
import { GrafanaTheme2 } from '@grafana/data';
import { useStyles2 } from '@grafana/ui';
import { BandGeometry } from '../layout/geometry';
import { Band, Block, Port, Slot } from '../types';
import { LabelOf } from './portLabel';
import { PortLook } from './portLook';
import { Box, getPortStyles, PortShape, PortStyles } from './PortShape';

/** Space around the ports of a band, in pixels. */
export const BAND_PADDING = 6;
/** Space between two ports, in pixels. */
const GAP = 2;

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

interface SlotShapeProps {
  slot: Slot;
  box: Box;
  cage: boolean;
  looks: Map<Port, PortLook>;
  titled: boolean;
  labelOf: LabelOf;
  styles: PortStyles;
  emptyStyle: string;
}

const SlotShape = ({ slot, box, cage, looks, titled, labelOf, styles, emptyStyle }: SlotShapeProps) => {
  if (slot.kind === 'empty') {
    return <rect {...box} rx={cage ? 0 : 3} className={emptyStyle} data-empty={slot.number} />;
  }
  if (slot.kind === 'port') {
    const { port, shared, number } = slot;
    const shape = { port, shared, box, cage, titled, styles };
    const look = looks.get(port);
    return <PortShape {...shape} label={labelOf(port, String(number), look)} look={look} />;
  }
  const boxes = laneBoxes(slot.lanes.length, box);
  return (
    <g data-lanes={slot.number}>
      {slot.lanes.map((port, i) =>
        port ? (
          <PortShape
            key={i}
            {...{ port, shared: slot.shared, box: boxes[i], titled, styles }}
            cage
            // The number is that of the whole cage.
            label={labelOf(port, '', looks.get(port))}
            look={looks.get(port)}
          />
        ) : (
          <rect key={i} {...boxes[i]} className={emptyStyle} />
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
  looks: Map<Port, PortLook>;
  /** Tooltip of the browser on each port. */
  titled: boolean;
  labelOf: LabelOf;
  /** Read by the screen readers. */
  label: string;
}

/** Rows of a band: those of its highest block. */
export const bandRows = (band: Band) => Math.max(1, ...band.blocks.map((b) => b.rows));

/** One band of a switch: the management ports, the main block and the cages. It places nothing itself. */
export const Faceplate = memo(function Faceplate({
  band,
  geometry,
  size,
  management,
  looks,
  titled,
  labelOf,
  label,
}: FaceplateProps) {
  const styles = useStyles2(getStyles);
  const portStyles = useStyles2(getPortStyles);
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
        looks={looks}
        titled={titled}
        labelOf={labelOf}
        styles={portStyles}
        emptyStyle={styles.empty}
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
          label={labelOf(port, 'M', looks.get(port))}
          cage={false}
          look={looks.get(port)}
          titled={titled}
          styles={portStyles}
        />
      ))}
      {band.blocks.map(drawBlock)}
    </svg>
  );
});

const getStyles = (theme: GrafanaTheme2) => ({
  plate: css({ fill: theme.colors.background.secondary, stroke: theme.colors.border.weak }),
  empty: css({ fill: 'none', stroke: theme.colors.border.weak }),
});
