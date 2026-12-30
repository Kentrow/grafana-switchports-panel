import React, { memo } from 'react';
import { css } from '@emotion/css';
import { GrafanaTheme2 } from '@grafana/data';
import { useStyles2 } from '@grafana/ui';
import { DrawnBand, laneGrid } from '../layout/geometry';
import { portKey } from '../layout/ports';
import { Block, Port, Slot } from '../types';
import { LabelOf } from './portLabel';
import { PortLook } from './portLook';
import { Box, emphasisOf, getPortStyles, KeyboardRole, MANAGEMENT_LABEL, PortShape, PortStyles } from './PortShape';

/** Space around the ports of a band, in pixels. */
export const BAND_PADDING = 6;
/** Space between two ports, in pixels. */
const GAP = 2;

/** Boxes of the lanes in their cage. */
function laneBoxes(count: number, { x, y, width, height }: Box): Box[] {
  const { columns, rows, at } = laneGrid(count);
  const w = (width - (columns - 1) * GAP) / columns;
  const h = (height - (rows - 1) * GAP) / rows;
  return Array.from({ length: count }, (_, i) => {
    const [column, row] = at(i);
    return { x: x + column * (w + GAP), y: y + row * (h + GAP), width: w, height: h };
  });
}

interface SlotDrawing {
  slot: Slot;
  box: Box;
  cage: boolean;
  looks: Map<Port, PortLook>;
  titled: boolean;
  highlighted?: Set<number>;
  keyboard?: KeyboardRole;
  labelOf: LabelOf;
  styles: PortStyles;
  emptyStyle: string;
}

/** A function and not a component: a refresh draws a thousand slots, and React would pay for each. */
function drawSlot(key: string, drawing: SlotDrawing) {
  const { slot, box, cage, looks, titled, highlighted, keyboard, labelOf, styles, emptyStyle } = drawing;
  if (slot.kind === 'empty') {
    return <rect key={key} {...box} rx={cage ? 0 : 3} className={emptyStyle} data-empty={slot.number} />;
  }
  if (slot.kind === 'port') {
    const { port, shared, number } = slot;
    const shape = { port, shared, box, cage, titled, emphasis: emphasisOf(port, highlighted), keyboard, styles };
    const look = looks.get(port);
    return <PortShape key={key} {...shape} label={labelOf(port, String(number), look)} look={look} />;
  }
  const boxes = laneBoxes(slot.lanes.length, box);
  return (
    <g key={key} data-lanes={slot.number}>
      {slot.lanes.map((port, i) =>
        port ? (
          <PortShape
            key={i}
            {...{ port, shared: slot.shared, box: boxes[i], titled, keyboard, styles }}
            cage
            emphasis={emphasisOf(port, highlighted)}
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
}

interface FaceplateProps {
  drawn: DrawnBand;
  /** Side of a port, in pixels. */
  size: number;
  looks: Map<Port, PortLook>;
  /** Tooltip of the browser on each port. */
  titled: boolean;
  /** Rows of the highlighted ports, when there are some. */
  highlighted?: Set<number>;
  keyboard?: KeyboardRole;
  labelOf: LabelOf;
  /** Read by the screen readers. */
  label: string;
}

/** One band of a switch: the management ports, the main block and the cages. It places nothing itself. */
export const Faceplate = memo(function Faceplate({
  drawn: { band, geometry, management, rows },
  size,
  looks,
  titled,
  highlighted,
  keyboard,
  labelOf,
  label,
}: FaceplateProps) {
  const styles = useStyles2(getStyles);
  const portStyles = useStyles2(getPortStyles);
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
    const cage = block.media === 'cage';
    const shared = {
      cage,
      looks,
      titled,
      highlighted,
      keyboard,
      labelOf,
      styles: portStyles,
      emptyStyle: styles.empty,
    };
    return block.slots.map((slot) =>
      drawSlot(`${i}-${slot.column}-${slot.row}`, { ...shared, slot, box: box(x + columnX(slot.column), slot.row) })
    );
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
          key={portKey(port)}
          port={port}
          box={box(Math.floor(i / rows), i % rows)}
          label={labelOf(port, MANAGEMENT_LABEL, looks.get(port))}
          cage={false}
          look={looks.get(port)}
          titled={titled}
          emphasis={emphasisOf(port, highlighted)}
          keyboard={keyboard}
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
