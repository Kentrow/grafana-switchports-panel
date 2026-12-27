import React from 'react';
import { css, cx } from '@emotion/css';
import { GrafanaTheme2 } from '@grafana/data';
import { Icon, Tooltip, useStyles2 } from '@grafana/ui';
import { Issue } from '../types';

const MAX_LISTED = 20;

/**
 * Discreet icon in a corner of the panel, the list on hover. It warns about the problems only: what is left out on
 * purpose stays within reach behind a neutral icon.
 */
export const IssueIndicator = ({ issues }: { issues: Issue[] }) => {
  const styles = useStyles2(getStyles);
  if (issues.length === 0) {
    return null;
  }
  const warnings = issues.filter((i) => i.level === 'warning');
  const sorted = [...warnings, ...issues.filter((i) => i.level === 'info')];
  const count = warnings.length;
  const label = count > 0 ? `${count} data ${count === 1 ? 'problem' : 'problems'}` : 'About the data';
  const content = (
    <div data-testid="issues-list">
      <strong>{label}</strong>
      <ul className={styles.list}>
        {sorted.slice(0, MAX_LISTED).map((issue, i) => (
          <li key={i}>{issue.message}</li>
        ))}
      </ul>
      {sorted.length > MAX_LISTED && <div>and {sorted.length - MAX_LISTED} more</div>}
    </div>
  );
  return (
    <Tooltip content={content} placement="bottom-end" interactive>
      <button
        type="button"
        className={cx(styles.button, count > 0 && styles.warning)}
        data-testid="issues"
        data-level={count > 0 ? 'warning' : 'info'}
        aria-label={label}
      >
        <Icon name={count > 0 ? 'exclamation-triangle' : 'info-circle'} />
        {count > 0 && <span>{count}</span>}
      </button>
    </Tooltip>
  );
};

const getStyles = (theme: GrafanaTheme2) => ({
  button: css({
    position: 'absolute',
    top: theme.spacing(0.5),
    right: theme.spacing(0.5),
    zIndex: 1,
    display: 'flex',
    alignItems: 'center',
    gap: theme.spacing(0.5),
    padding: theme.spacing(0.25, 0.75),
    border: 'none',
    borderRadius: theme.shape.radius.default,
    background: theme.colors.background.secondary,
    color: theme.colors.text.secondary,
    fontSize: theme.typography.pxToRem(12),
    cursor: 'default',
  }),
  warning: css({ color: theme.colors.warning.text }),
  list: css({
    margin: theme.spacing(0.5, 0, 0),
    paddingLeft: theme.spacing(2),
    maxWidth: 420,
  }),
});
