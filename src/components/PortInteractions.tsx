import React, { useLayoutEffect, useRef, useState } from 'react';
import { css, cx } from '@emotion/css';
import { GrafanaTheme2, LinkModel } from '@grafana/data';
import { ContextMenu, linkModelToContextMenuItems, MenuItem, useStyles2 } from '@grafana/ui';
import { cardPosition } from '../layout/geometry';
import { DrawnPort } from '../layout/ports';
import { Port } from '../types';
import { followLink, hasLinks, LinkContext, portLinks } from './links';
import { CardContext, PortCard } from './PortCard';
import { PortLook } from './portLook';

const CARD_OFFSET = 12;
const CARD_WIDTH = 360;

interface Props extends CardContext {
  /** The ports drawn, by row of the table. */
  ports: Map<number, DrawnPort>;
  looks: Map<Port, PortLook>;
  links: LinkContext;
  tooltip: boolean;
  /** Size of the panel, that the card stays in: it may cover the legend. */
  width: number;
  height: number;
  children: React.ReactNode;
}

interface Menu {
  x: number;
  y: number;
  links: LinkModel[];
}

/**
 * Pointer on the front panels: the card of a port, and its data links, followed directly or from a menu. The hover is
 * the state of this component, and the drawing its children: it is never rendered again for it.
 */
export function PortInteractions({ ports, looks, links, tooltip, width, height, children, ...context }: Props) {
  const styles = useStyles2(getStyles);
  const panelRef = useRef<HTMLDivElement>(null);
  const cardRef = useRef<HTMLDivElement>(null);
  const [hover, setHover] = useState<number | null>(null);
  const [menu, setMenu] = useState<Menu | null>(null);
  // Position of the pointer in the panel. Moving within a port only moves the card.
  const pointer = useRef({ x: 0, y: 0 });

  /** Row of the port under the pointer, from the data-row attribute of its shape. */
  const rowAt = (target: EventTarget): number | null => {
    const row = target instanceof Element ? target.closest('[data-row]')?.getAttribute('data-row') : undefined;
    return row && ports.has(Number(row)) ? Number(row) : null;
  };

  /** Measures the card once drawn, and moves it next to the pointer, inside the panel. */
  const placeCard = () => {
    const card = cardRef.current;
    if (card) {
      const size = { width: card.offsetWidth, height: card.offsetHeight };
      const { left, top } = cardPosition(pointer.current, size, { width, height }, CARD_OFFSET);
      card.style.left = `${left}px`;
      card.style.top = `${top}px`;
    }
  };
  // Before the browser paints the card of another port.
  useLayoutEffect(placeCard);

  const onMouseMove = (event: React.MouseEvent) => {
    const row = tooltip && !menu ? rowAt(event.target) : null;
    if (row !== null && panelRef.current) {
      const box = panelRef.current.getBoundingClientRect();
      pointer.current = { x: event.clientX - box.left, y: event.clientY - box.top };
    }
    if (row === hover) {
      placeCard();
    } else {
      setHover(row);
    }
  };

  const onClick = (event: React.MouseEvent) => {
    const row = rowAt(event.target);
    const found = row === null ? [] : portLinks(context.table, row, links);
    if (found.length === 1) {
      followLink(found[0], event);
    } else if (found.length > 1) {
      setHover(null);
      setMenu({ x: event.clientX, y: event.clientY, links: found });
    }
  };

  const drawn = hover === null ? undefined : ports.get(hover);
  return (
    <div ref={panelRef} className={styles.panel}>
      <div
        className={cx(styles.scroll, hasLinks(context.table, links.defaults) && styles.clickable)}
        onMouseMove={onMouseMove}
        onMouseLeave={() => setHover(null)}
        onClick={onClick}
      >
        {children}
      </div>
      {drawn && (
        <div
          ref={cardRef}
          className={styles.card}
          style={{ maxWidth: Math.min(CARD_WIDTH, width - 2 * CARD_OFFSET), maxHeight: height - 2 * CARD_OFFSET }}
        >
          <PortCard drawn={drawn} look={looks.get(drawn.port)} {...context} />
        </div>
      )}
      {menu && (
        <ContextMenu
          x={menu.x}
          y={menu.y}
          onClose={() => setMenu(null)}
          renderMenuItems={() =>
            linkModelToContextMenuItems(() => menu.links).map((item, i) => <MenuItem key={i} {...item} />)
          }
        />
      )}
    </div>
  );
}

const getStyles = (theme: GrafanaTheme2) => ({
  panel: css({ position: 'relative', flex: 1, minHeight: 0 }),
  scroll: css({ width: '100%', height: '100%', overflow: 'auto' }),
  clickable: css({ '[data-row]': { cursor: 'pointer' } }),
  card: css({
    position: 'absolute',
    zIndex: theme.zIndex.tooltip,
    overflow: 'hidden',
    pointerEvents: 'none',
    padding: theme.spacing(1),
    background: theme.colors.background.elevated,
    border: `1px solid ${theme.colors.border.weak}`,
    borderRadius: theme.shape.radius.default,
    boxShadow: theme.shadows.z2,
    fontSize: theme.typography.pxToRem(12),
  }),
});
