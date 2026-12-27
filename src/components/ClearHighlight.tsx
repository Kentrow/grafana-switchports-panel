import React from 'react';
import { locationService } from '@grafana/runtime';
import { Button } from '@grafana/ui';
import { variableName } from './variables';

interface Props {
  /** Highlight variable, as written in the options. */
  variable: string;
  /** Names of the highlighted ports. */
  names: string[];
}

/** Empties the highlight variable through the URL, which Grafana applies to the dashboard variable. */
export const ClearHighlight = ({ variable, names }: Props) => (
  <Button
    size="sm"
    variant="secondary"
    fill="outline"
    icon="times"
    tooltip="Clear the highlight"
    data-testid="clear-highlight"
    onClick={() => locationService.partial({ [`var-${variableName(variable)}`]: '' }, true)}
  >
    {names.length === 1 ? names[0] : `${names.length} ports`}
  </Button>
);
