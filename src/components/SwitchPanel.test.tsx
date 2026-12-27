import React from 'react';
import { render, screen } from '@testing-library/react';
import { loadFixture } from '../testing/fixtures';
import { panelProps } from '../testing/panel';
import { SwitchPanel } from './SwitchPanel';

describe('SwitchPanel', () => {
  it('reads the rows of the quick start', () => {
    render(<SwitchPanel {...panelProps(loadFixture('quick-start'))} />);
    expect(screen.getByTestId('switch-ports')).toHaveTextContent('5 rows received');
  });
});
