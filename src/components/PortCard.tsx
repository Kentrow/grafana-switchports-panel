import React from 'react';
import { css } from '@emotion/css';
import { Field, FieldConfig, formattedValueToString, getValueFormat, GrafanaTheme2 } from '@grafana/data';
import { useStyles2 } from '@grafana/ui';
import { extraFields, extraText } from '../data/card';
import { columnFields, columnReader, PortsTable } from '../data/mapping';
import { adminText, poeText } from '../data/status';
import { toText } from '../data/text';
import { DrawnPort } from '../layout/ports';
import { ColumnMapping, PortState } from '../types';
import { PortLook } from './portLook';
import { STATE_TEXT } from './states';

export interface CardContext {
  table: PortsTable;
  columns: ColumnMapping;
  /** Extra columns to show, in this order; all of them when empty. */
  cardColumns: string[];
  /** Field config of the panel, to tell the settings of a column from those of all. */
  defaults: FieldConfig;
}

type Row = [title: string, text: string | undefined];

const speedText = (speed: number | undefined) =>
  speed ? formattedValueToString(getValueFormat('Mbits')(speed)) : undefined;

const fieldTitle = (field: Field) => field.config.displayName || field.name;

const capital = (text: string) => text.charAt(0).toUpperCase() + text.slice(1);

/** What the card says of a port, in the order of the reading: what it is, how it goes, then the other columns. */
function cardRows({ port, shared }: DrawnPort, look: PortLook | undefined, context: CardContext): Row[] {
  const { table, columns, cardColumns, defaults } = context;
  const cell = (column: keyof ColumnMapping) => columnReader(table.frame, column, columns)(port.row);
  const extras = extraFields(table.frame, columns, cardColumns);
  const own: Row[] = [
    ['Full name', port.descr === port.name ? undefined : port.descr],
    ['Description', port.description],
    // The text of a fault, such as err-disabled: IF-MIB has only numbers.
    ['Status', port.state === 'fault' ? toText(cell('status')) : undefined],
    ['Admin status', adminText(cell('admin_status'))],
    ['Speed', speedText(port.speed)],
  ];
  // A colour field such as speed or vlan already has its row.
  const contract = (['speed', 'vlan', 'poe_status'] as const).flatMap((c) => columnFields(table.frame, c, columns));
  const value: Row[] = look?.field && !contract.includes(look.field) ? [[fieldTitle(look.field), look.valueText]] : [];
  return [
    ...own,
    ...value,
    ['VLAN', port.vlan],
    ['PoE', poeText(cell('poe_status'))],
    ['Aggregate', port.lag],
    ['Same place', shared.map((p) => `${p.name} (${STATE_TEXT[p.state]})`).join(', ')],
    ...extras
      .filter((field) => field !== look?.field)
      .map((field): Row => [fieldTitle(field), extraText(field, port.row, defaults)]),
  ];
}

/** Card of the port under the pointer. */
export const PortCard = ({ drawn, look, ...context }: CardContext & { drawn: DrawnPort; look?: PortLook }) => {
  const styles = useStyles2(getStyles);
  const { port, shared } = drawn;
  const alerts = [port, ...shared].flatMap((p) => (p.alerts ?? []).map((alert) => ({ alert, of: p })));
  return (
    <div data-testid="port-card">
      <div className={styles.header}>
        <strong>{port.name}</strong>
        <span className={styles[port.state]}>{capital(STATE_TEXT[port.state])}</span>
      </div>
      <table className={styles.table}>
        <tbody>
          {cardRows(drawn, look, context)
            .filter(([, text]) => text)
            // Keyed by position: an extra column can be named like a row of the card, such as Speed.
            .map(([title, text], i) => (
              <tr key={i}>
                <th>{title}</th>
                <td>{text}</td>
              </tr>
            ))}
        </tbody>
      </table>
      {alerts.length > 0 && (
        <div className={styles.alerts} data-testid="port-card-alerts">
          <div className={styles.muted}>Active alerts</div>
          <ul>
            {alerts.map(({ alert, of }, i) => (
              <li key={i}>
                {alert.name}
                {alert.severity && (
                  <span className={alert.critical ? styles.critical : styles.muted}> · {alert.severity}</span>
                )}
                {of !== port && <span className={styles.muted}> · {of.name}</span>}
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
};

const getStyles = (theme: GrafanaTheme2) => {
  const states: Record<PortState, string> = {
    up: css({ color: theme.colors.success.text }),
    down: css({ color: theme.colors.text.secondary }),
    disabled: css({ color: theme.colors.text.secondary }),
    fault: css({ color: theme.colors.error.text }),
    expected: css({ color: theme.colors.error.text }),
    absent: css({ color: theme.colors.text.secondary }),
    unknown: css({ color: theme.colors.text.secondary }),
  };
  return {
    ...states,
    header: css({
      display: 'flex',
      justifyContent: 'space-between',
      gap: theme.spacing(2),
      marginBottom: theme.spacing(0.5),
    }),
    table: css({
      borderCollapse: 'collapse',
      th: {
        fontWeight: theme.typography.fontWeightRegular,
        color: theme.colors.text.secondary,
        paddingRight: theme.spacing(1.5),
        textAlign: 'left',
        verticalAlign: 'top',
        whiteSpace: 'nowrap',
      },
      td: { wordBreak: 'break-word' },
    }),
    alerts: css({
      marginTop: theme.spacing(0.75),
      paddingTop: theme.spacing(0.75),
      borderTop: `1px solid ${theme.colors.border.weak}`,
      ul: { listStyle: 'none' },
    }),
    muted: css({ color: theme.colors.text.secondary }),
    critical: css({ color: theme.colors.error.text }),
  };
};
