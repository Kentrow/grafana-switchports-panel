import React from 'react';
import { css } from '@emotion/css';
import { GrafanaTheme2, LinkModel } from '@grafana/data';
import { Icon, useStyles2 } from '@grafana/ui';
import { summaryOf } from '../layout/summary';
import { SwitchDevice } from '../model';
import { Alert } from '../types';

const MAX_ALERTS = 3;

const alertText = ({ name, port }: Alert) => (port === undefined ? name : `${name} (${port})`);

interface Props {
  device: SwitchDevice;
  links: LinkModel[];
  showSummary: boolean;
}

/** Name of a switch, as a link, or as a button for the menu of several: the panel finds it by its data-switch. */
const Name = ({ device, links, className }: { device: string; links: LinkModel[]; className: string }) => {
  switch (links.length) {
    case 0:
      return device;
    case 1:
      return (
        <a className={className} href={links[0].href} target={links[0].target} data-switch={device}>
          {device}
        </a>
      );
    default:
      return (
        <button type="button" className={className} aria-haspopup="menu" data-switch={device}>
          {device}
        </button>
      );
  }
};

/** Name of a switch, its ports in a few numbers, and the alerts that no port shows. */
export const DeviceTitle = ({ device, links, showSummary }: Props) => {
  const styles = useStyles2(getStyles);
  const { up, free, alerted, critical } = summaryOf(device);
  const alerts = device.alerts.map(alertText);
  const more = alerts.length > MAX_ALERTS ? `, +${alerts.length - MAX_ALERTS} more` : '';
  if (!device.device && !showSummary && alerts.length === 0) {
    return null;
  }
  return (
    <div className={styles.line}>
      {device.device && (
        <h6 className={styles.title}>
          <Name device={device.device} links={links} className={styles.link} />
        </h6>
      )}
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
  link: css({
    padding: 0,
    border: 'none',
    background: 'none',
    font: 'inherit',
    color: theme.colors.text.link,
    '&:hover': { textDecoration: 'underline' },
    '&:focus-visible': { outline: `2px solid ${theme.colors.primary.main}`, outlineOffset: 2 },
  }),
  summary: css({ color: theme.colors.text.secondary }),
  warning: css({ color: theme.colors.warning.text }),
  critical: css({ color: theme.colors.error.text }),
});
