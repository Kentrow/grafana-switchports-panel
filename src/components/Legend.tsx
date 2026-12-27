import React, { memo } from 'react';
import { css, cx } from '@emotion/css';
import { GrafanaTheme2 } from '@grafana/data';
import { useStyles2 } from '@grafana/ui';
import { PortState } from '../types';
import { ColourKey } from './portLook';
import { getPortStyles, Mark } from './PortShape';
import { STATE_TEXT } from './states';

/** Values listed in the key of a column. */
const MAX_ITEMS = 20;
const SIDE = 11;

interface Props {
  counts: Array<{ state: PortState; count: number }>;
  keys: ColourKey[];
}

/** The drawing of a state, small: the same outline and the same marks as the ports. */
const StateSwatch = ({ state, coloured }: { state: PortState; coloured: boolean }) => {
  const styles = useStyles2(getPortStyles);
  const box = { x: 1, y: 1, width: SIDE, height: SIDE };
  // The active ports have the colour of their value: none of them is the green of the state.
  const look = state === 'up' && coloured ? styles.coloured : styles[state];
  return (
    <svg width={SIDE + 2} height={SIDE + 2} aria-hidden>
      <rect {...box} rx={2} className={cx(styles.copper, look)} />
      <Mark state={state} box={box} styles={styles} />
    </svg>
  );
};

/** Ports in each state, then the meaning of the colours. Memoized: neither changes on hover. */
export const Legend = memo(function Legend({ counts, keys }: Props) {
  const styles = useStyles2(getStyles);
  return (
    <div className={styles.legend} data-testid="legend">
      <ul>
        {counts.map(({ state, count }) => (
          <li key={state}>
            <StateSwatch state={state} coloured={keys.length > 0} />
            {count} {STATE_TEXT[state]}
          </li>
        ))}
      </ul>
      {keys.map((key, i) => (
        <div key={i} className={styles.key}>
          <span className={styles.title}>{key.title}</span>
          {'items' in key ? (
            <ul>
              {key.items.slice(0, MAX_ITEMS).map(({ text, color }, j) => (
                <li key={j}>
                  <i className={styles.swatch} style={{ background: color }} />
                  {text}
                </li>
              ))}
              {key.items.length > MAX_ITEMS && <li>+{key.items.length - MAX_ITEMS} more</li>}
            </ul>
          ) : (
            <span className={styles.scale}>
              {key.min}
              <i
                className={styles.gradient}
                style={{ background: `linear-gradient(to right, ${key.gradient.join(', ')})` }}
              />
              {key.max}
            </span>
          )}
        </div>
      ))}
    </div>
  );
});

const getStyles = (theme: GrafanaTheme2) => {
  const line = { display: 'flex', alignItems: 'center' } as const;
  return {
    legend: css({
      ...line,
      flex: 'none',
      flexWrap: 'wrap',
      gap: theme.spacing(0.25, 3),
      // A long key does not push the switches out of the panel.
      maxHeight: '40%',
      overflow: 'auto',
      paddingTop: theme.spacing(0.5),
      color: theme.colors.text.secondary,
      fontSize: theme.typography.pxToRem(12),
      ul: { ...line, flexWrap: 'wrap', gap: theme.spacing(0.25, 1.5), listStyle: 'none' },
      li: { ...line, gap: theme.spacing(0.5), whiteSpace: 'nowrap' },
    }),
    key: css({ ...line, flexWrap: 'wrap', gap: theme.spacing(0.25, 1.5) }),
    title: css({ color: theme.colors.text.primary }),
    swatch: css({ width: SIDE, height: SIDE, borderRadius: 2 }),
    scale: css({ ...line, gap: theme.spacing(0.75) }),
    gradient: css({ width: 100, height: SIDE, borderRadius: 2 }),
  };
};
