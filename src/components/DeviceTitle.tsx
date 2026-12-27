import React from 'react';
import { css } from '@emotion/css';
import { GrafanaTheme2 } from '@grafana/data';
import { Icon, useStyles2 } from '@grafana/ui';
import { summaryOf } from '../layout/summary';
import { SwitchDevice } from '../model';
import { Alert } from '../types';

const MAX_ALERTS = 3;

const alertText = ({ name, port }: Alert) => (port === undefined ? name : `${name} (${port})`);

/** Name of a switch, its ports in a few numbers, and the alerts that no port shows. */
export const DeviceTitle = ({ device, showSummary }: { device: SwitchDevice; showSummary: boolean }) => {
  const styles = useStyles2(getStyles);
  const { up, free, alerted, critical } = summaryOf(device);
  const alerts = device.alerts.map(alertText);
  const more = alerts.length > MAX_ALERTS ? `, +${alerts.length - MAX_ALERTS} more` : '';
  if (!device.device && !showSummary && alerts.length === 0) {
    return null;
  }
  return (
    <div className={styles.line}>
      {device.device && <h6 className={styles.title}>{device.device}</h6>}
      {showSummary && (
        <span className={styles.summary} data-testid={`summary-${device.device}`}>
          {up} up · {free} free
          {alerted > 0 && (
            <>
              {' · '}
              <span className={critical ? styles.critical : styles.warning}>{alerted} in alert</span>
            </>
          )}
        </span>
      )}
      {alerts.length > 0 && (
        <span
          className={device.alerts.some((a) => a.critical) ? styles.critical : styles.warning}
          title={alerts.join(', ')}
          data-testid={`device-alerts-${device.device}`}
        >
          <Icon name="bell" size="sm" /> {alerts.slice(0, MAX_ALERTS).join(', ')}
          {more}
        </span>
      )}
    </div>
  );
};

const getStyles = (theme: GrafanaTheme2) => ({
  line: css({
    display: 'flex',
    flexWrap: 'wrap',
    alignItems: 'baseline',
    gap: theme.spacing(0, 1.5),
    // Clear of the list of the data problems, in the corner.
    margin: theme.spacing(0, 5, 0.5, 0),
    fontSize: theme.typography.pxToRem(12),
  }),
  title: css({ margin: 0, fontSize: theme.typography.pxToRem(14) }),
  summary: css({ color: theme.colors.text.secondary }),
  warning: css({ color: theme.colors.warning.text }),
  critical: css({ color: theme.colors.error.text }),
});
