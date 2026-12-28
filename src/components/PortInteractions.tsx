import React, { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { css, cx } from '@emotion/css';
import { GrafanaTheme2, LinkModel } from '@grafana/data';
import { ContextMenu, linkModelToContextMenuItems, MenuItem, Portal, useStyles2 } from '@grafana/ui';
import { cardPosition, DrawnBand } from '../layout/geometry';
import { lagPeers } from '../layout/highlight';
import { Direction, neighbour, portPlaces } from '../layout/navigation';
import { DrawnPort } from '../layout/ports';
import { DeviceLayout, Port } from '../types';
import { followLink, hasLinks, LinkContext, portLinks } from './links';
import { CardContext, PortCard } from './PortCard';
import { PortLook } from './portLook';

const CARD_OFFSET = 12;
const CARD_WIDTH = 360;

interface Props extends CardContext {
  /** The ports drawn, by row of the table. */
  ports: Map<number, DrawnPort>;
  /** The switches as they are drawn, for the arrow keys. */
  drawn: Array<{ device: DeviceLayout; bands: DrawnBand[] }>;
  looks: Map<Port, PortLook>;
  links: LinkContext;
  /** Links of the names of the switches. */
  deviceLinks: Map<string, LinkModel[]>;
  tooltip: boolean;
  children: React.ReactNode;
}

interface Menu {
  x: number;
  y: number;
  links: LinkModel[];
  /** What opened it from the keyboard, and has the focus back once it is closed. */
  opener?: Element;
}

const DIRECTIONS: Record<string, Direction | undefined> = {
  ...{ ArrowLeft: 'left', ArrowRight: 'right', ArrowUp: 'up', ArrowDown: 'down' },
  ...{ Home: 'home', End: 'end' },
};

/** Keeps one port as the tab stop of all the switches: this one, else the one that is already, else the first. */
function keepTabStop(root: Element, port?: Element | null): Element | null {
  const stops = root.querySelectorAll('[data-row][tabindex="0"]');
  const stop = port ?? stops[0] ?? root.querySelector('[data-row][tabindex]');
  stops.forEach((other) => other !== stop && other.setAttribute('tabindex', '-1'));
  stop?.setAttribute('tabindex', '0');
  return stop;
}

const focusOn = (element: Element | null | undefined) =>
  (element instanceof HTMLElement || element instanceof SVGElement) && element.focus();

/**
 * Pointer and keyboard on the front panels: the card of a port, its data links and those of the names of the switches,
 * followed directly or from a menu, and the arrow keys between the ports. The port under the pointer or the focus is the
 * state of this component, and the drawing its children: it is never rendered again for it.
 */
export function PortInteractions(props: Props) {
  const { ports, drawn, looks, links, deviceLinks, tooltip, children, ...context } = props;
  const styles = useStyles2(getStyles);
  const panelRef = useRef<HTMLDivElement>(null);
  const cardRef = useRef<HTMLDivElement>(null);
  const [hover, setHover] = useState<number | null>(null);
  const [menu, setMenu] = useState<Menu | null>(null);
  // Position of the pointer in the window. Moving within a port only moves the card.
  const pointer = useRef({ x: 0, y: 0 });
  // A click also gives the focus, which must not move the card.
  const pressed = useRef(false);

  /** Puts the card beside a port, for the keyboard. */
  const pointAt = (port: Element) => {
    const box = port.getBoundingClientRect();
    pointer.current = { x: box.right, y: box.top + box.height / 2 };
  };

  const shapeOf = (row: number) => panelRef.current?.querySelector(`[data-row="${row}"]`);

  /** Row of the port under the pointer or the focus, from the data-row attribute of its shape. */
  const rowAt = (target: EventTarget): number | null => {
    const row = target instanceof Element ? target.closest('[data-row]')?.getAttribute('data-row') : undefined;
    return row && ports.has(Number(row)) ? Number(row) : null;
  };

  /** Measures the card once drawn, and moves it next to the pointer, inside the window: a panel can be too low for it. */
  const placeCard = () => {
    const card = cardRef.current;
    if (card) {
      const size = { width: card.offsetWidth, height: card.offsetHeight };
      const screen = { width: window.innerWidth, height: window.innerHeight };
      const { left, top } = cardPosition(pointer.current, size, screen, CARD_OFFSET);
      card.style.left = `${left}px`;
      card.style.top = `${top}px`;
    }
  };
  // Before the browser paints the card of another port.
  useLayoutEffect(placeCard);

  // The page can scroll below the card, also to show the port that gets the focus.
  useEffect(() => {
    if (hover === null) {
      return;
    }
    const onScroll = () => {
      const port = shapeOf(hover);
      if (port && port === document.activeElement) {
        pointAt(port);
        placeCard();
      } else {
        setHover(null);
      }
    };
    window.addEventListener('scroll', onScroll, true);
    return () => window.removeEventListener('scroll', onScroll, true);
  }, [hover]);

  // The other ports of the aggregate, marked in the drawing itself: it is not rendered again.
  const peersOf = useMemo(() => lagPeers([...ports.values()]), [ports]);
  useLayoutEffect(() => {
    const peers = (hover === null ? [] : peersOf(hover)).flatMap((row) => shapeOf(row) ?? []);
    peers.forEach((peer) => peer.setAttribute('data-peer', ''));
    return () => peers.forEach((peer) => peer.removeAttribute('data-peer'));
  }, [hover, peersOf]);

  const onMouseMove = (event: React.MouseEvent) => {
    const row = menu ? null : rowAt(event.target);
    pointer.current = { x: event.clientX, y: event.clientY };
    if (row === hover) {
      placeCard();
    } else {
      setHover(row);
    }
  };

  // The ports drawn anew are not tab stops: they are only searched when the last one is gone.
  const tabStop = useRef<Element | null>(null);
  useLayoutEffect(() => {
    const root = panelRef.current;
    if (root && !(root.contains(tabStop.current) && tabStop.current?.getAttribute('tabindex') === '0')) {
      tabStop.current = keepTabStop(root);
    }
  }, [children]);

  /** Links of the port or of the name of the switch under the pointer or the focus. */
  const linksAt = (target: EventTarget): LinkModel[] => {
    const row = rowAt(target);
    const name = target instanceof Element ? target.closest('[data-switch]')?.getAttribute('data-switch') : undefined;
    return row !== null ? portLinks(context.table, row, links) : (deviceLinks.get(name ?? '') ?? []);
  };

  /** Follows the only link, or opens the menu of several. */
  const open = (event: React.MouseEvent | React.KeyboardEvent, x: number, y: number, opener?: Element) => {
    const found = linksAt(event.target);
    if (found.length > 0) {
      event.preventDefault();
    }
    if (found.length === 1) {
      followLink(found[0], event);
    } else if (found.length > 1) {
      setHover(null);
      setMenu({ x, y, links: found, opener });
    }
  };

  /** Below what has the focus: the keyboard has no pointer. */
  const openFromKeyboard = (event: React.MouseEvent | React.KeyboardEvent, target: Element) => {
    const box = target.getBoundingClientRect();
    open(event, box.left + box.width / 2, box.bottom, target);
  };

  const onClick = (event: React.MouseEvent) => {
    const name = event.target instanceof Element ? event.target.closest('[data-switch]') : null;
    if (name instanceof HTMLAnchorElement && (event.ctrlKey || event.metaKey || event.shiftKey)) {
      // Another tab or window: the browser knows what to do with a link.
      return;
    }
    // Enter on the name of a switch is a click without position.
    if (name && event.detail === 0) {
      openFromKeyboard(event, name);
    } else {
      open(event, event.clientX, event.clientY);
    }
  };

  const onFocus = (event: React.FocusEvent) => {
    const row = rowAt(event.target);
    if (row === null || !panelRef.current) {
      return;
    }
    tabStop.current = keepTabStop(panelRef.current, event.target);
    if (!pressed.current) {
      pointAt(event.target);
      setHover(row);
    }
  };

  const onKeyDown = (event: React.KeyboardEvent) => {
    const row = rowAt(event.target);
    if (row === null || !(event.target instanceof Element)) {
      return;
    }
    const direction = DIRECTIONS[event.key];
    if (direction) {
      // At an end too: the key does not scroll the page.
      event.preventDefault();
      const next = neighbour(portPlaces(drawn), row, direction);
      focusOn(next === undefined ? undefined : shapeOf(next));
    } else if (event.key === 'Escape' && (hover !== null || menu)) {
      // Closes the card first, or the menu that does not have the focus yet. With nothing to close, the key goes on to
      // Grafana, which leaves the view of the panel.
      event.stopPropagation();
      setHover(null);
      setMenu(null);
    } else if (event.key === 'Enter' || event.key === ' ') {
      openFromKeyboard(event, event.target);
    }
  };

  const closeMenu = () => {
    setMenu(null);
    focusOn(menu?.opener);
  };

  const hovered = hover === null ? undefined : ports.get(hover);
  return (
    <div ref={panelRef} className={styles.panel}>
      <div
        className={cx(styles.scroll, styles.marks, hasLinks(context.table, links.defaults) && styles.clickable)}
        onMouseMove={onMouseMove}
        onMouseLeave={() => {
          pressed.current = false;
          setHover(null);
        }}
        onMouseDown={() => (pressed.current = true)}
        onMouseUp={() => (pressed.current = false)}
        onClick={onClick}
        onFocus={onFocus}
        onBlur={() => setHover(null)}
        onKeyDown={onKeyDown}
      >
        {children}
      </div>
      {tooltip && hovered && (
        <Portal>
          <div ref={cardRef} className={styles.card}>
            <PortCard drawn={hovered} look={looks.get(hovered.port)} {...context} />
          </div>
        </Portal>
      )}
      {menu && (
        <ContextMenu
          x={menu.x}
          y={menu.y}
          onClose={closeMenu}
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
  marks: css({
    '[data-peer] > rect:first-of-type': {
      // Over the colour of the value, which is on the element.
      stroke: `${theme.colors.primary.main} !important`,
      strokeWidth: 3,
      strokeDasharray: 'none',
    },
    '[data-row]:focus': { outline: 'none' },
    // Firefox draws no outline around the groups of an SVG. In the colour of the text: it is not a highlight.
    '[data-row]:focus-visible > rect:first-of-type': {
      stroke: `${theme.colors.text.primary} !important`,
      strokeWidth: 3,
      strokeDasharray: 'none',
    },
    'span[data-row]:focus-visible': { outline: `2px solid ${theme.colors.text.primary}` },
    'span[data-peer]': { outline: `2px solid ${theme.colors.primary.main}` },
  }),
  clickable: css({ '[data-row]': { cursor: 'pointer' } }),
  card: css({
    position: 'fixed',
    zIndex: theme.zIndex.tooltip,
    maxWidth: `min(${CARD_WIDTH}px, 100vw - ${2 * CARD_OFFSET}px)`,
    maxHeight: `calc(100vh - ${2 * CARD_OFFSET}px)`,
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
