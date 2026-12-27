import React from 'react';
import { PanelProps } from '@grafana/data';
import { PanelDataErrorView } from '@grafana/runtime';
import { SwitchPortsOptions } from '../types';

/** Placeholder: counts the rows received, until the faceplate is drawn. */
export function SwitchPanel({ id, data, fieldConfig }: PanelProps<SwitchPortsOptions>) {
  const rows = data.series.reduce((n, frame) => n + frame.length, 0);
  if (rows === 0) {
    return <PanelDataErrorView panelId={id} fieldConfig={fieldConfig} data={data} />;
  }
  return <div data-testid="switch-ports">{rows} rows received</div>;
}
