import React from 'react';
import { createTheme } from '@grafana/data';
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { csvToFrame, loadFixture } from '../testing/fixtures';
import { panelProps } from '../testing/panel';
import { series } from '../testing/series';
import { DEFAULT_OPTIONS } from '../types';
import { SwitchPanel } from './SwitchPanel';

const draw = (fixture: string, ...rest: Parameters<typeof panelProps> extends [unknown, ...infer R] ? R : never) =>
  render(<SwitchPanel {...panelProps(loadFixture(fixture), ...rest)} />);
const portNames = (root: HTMLElement = document.body) =>
  [...root.querySelectorAll('[data-port]')].map((p) => p.getAttribute('data-port'));

describe('SwitchPanel', () => {
  it('draws the ports of the quick start, each with its number', () => {
    draw('quick-start');
    const device = screen.getByTestId('device-sw-hq-01');
    expect(device).toHaveTextContent('sw-hq-01');
    expect(portNames(device)).toEqual(['Gi1/0/1', 'Gi1/0/2', 'Gi1/0/3', 'Gi1/0/4', 'Te1/1/1']);
    expect(within(device).getByTestId('port-Gi1/0/4')).toHaveTextContent('4');
  });

  it('draws one band per member of a stack, with its number, and the management port once', () => {
    draw('stack');
    expect(screen.getAllByTestId('band').map((b) => b.getAttribute('data-member'))).toEqual(['1', '2', '3']);
    expect(screen.getAllByTestId('band-label').map((l) => l.textContent)).toEqual(['1', '2', '3']);
    expect(screen.getAllByTestId('port-Gi0/0')).toHaveLength(1);
  });

  it('keeps the ports of the members one above the other, with the management port on one of them', () => {
    draw('stack');
    const x = (name: string) => screen.getByTestId(`port-${name}`).querySelector('rect')!.getAttribute('x');
    expect(x('Gi2/0/1')).toBe(x('Gi1/0/1'));
    expect(x('Te3/1/1')).toBe(x('Te1/1/1'));
  });

  it('separates the lanes of a cage', () => {
    draw('breakout');
    const [first, second] = [1, 2].map((n) => screen.getByTestId(`port-Ethernet1/49/${n}`).querySelector('rect')!);
    const number = (rect: Element, name: string) => Number(rect.getAttribute(name));
    // The outline takes half a pixel on each side: two pixels leave one of them empty.
    expect(number(second, 'x') - number(first, 'x') - number(first, 'width')).toBe(2);
  });

  it('leaves the band without label when the switch has only one', () => {
    draw('zero-based');
    expect(screen.queryByTestId('band-label')).toBeNull();
  });

  it('draws the lanes of a port broken out in its cage', () => {
    draw('breakout');
    const cage = screen.getByTestId('device-nx-os').querySelector('[data-lanes="49"]');
    expect(portNames(cage as HTMLElement)).toEqual([1, 2, 3, 4].map((n) => `Ethernet1/49/${n}`));
  });

  it('draws the ports without position apart, by name', () => {
    draw('noise');
    const unplaced = screen.getByTestId('unplaced');
    expect(portNames(unplaced)).toEqual(['Uplink to core', 'Gi1/2/3/4/5']);
    expect(unplaced).toHaveTextContent('Uplink to core');
  });

  it('names each port and the interfaces that share its place', () => {
    draw('shared-cages');
    expect(screen.getByTestId('port-Te1/1/1')).toHaveAttribute(
      'aria-label',
      'Te1/1/1: link up (same place: Fo1/1/1, Gi1/1/1)'
    );
  });

  it('names each port with its state, its description, its value and its alerts', () => {
    const table = csvToFrame('port,status,description,load\n1,up,Reception,12\n2,down,,\n', 'A');
    const alerts = csvToFrame('alertname,port\nErrors,1\n', 'B');
    render(<SwitchPanel {...panelProps([table, alerts], { valueFields: ['load'] })} />);
    const name = (port: string) => screen.getByTestId(`port-${port}`).getAttribute('aria-label');
    expect(name('1')).toBe('1: link up, Reception, load 12, 1 alert: Errors');
    expect(name('2')).toBe('2: no link');
  });

  it('names a port with what is written on it: a voice command says what is seen', () => {
    draw('views', { label: 'vlan' });
    expect(screen.getByTestId('port-Gi1/0/2')).toHaveAttribute('aria-label', 'Gi1/0/2: link up, 10');
    // The number of the alerts is in the name, in words, and not in the text of the port.
    draw('alerts');
    expect(screen.getAllByTestId('port-Gi1/0/7')[1].querySelector('text')?.textContent).toBe('7');
    expect(screen.getAllByTestId('port-Gi1/0/7')[1]).toHaveTextContent(/^7$/);
  });

  it('draws the missing numbers without a port', () => {
    draw('noise');
    expect(document.querySelectorAll('[data-empty]')).toHaveLength(4);
  });

  it('tells the state of each port, in the drawing and in words', () => {
    render(<SwitchPanel {...panelProps(loadFixture('states'), { expectedUp: 'expected' })} />);
    const told = (name: string) => {
      const port = screen.getByTestId(`port-${name}`);
      return [port.getAttribute('data-state'), port.getAttribute('aria-label')];
    };
    expect([1, 2, 3, 4, 5, 6].map((n) => told(`Gi1/0/${n}`))).toEqual([
      ['up', 'Gi1/0/1: link up, Reception'],
      ['down', 'Gi1/0/2: no link'],
      ['disabled', 'Gi1/0/3: disabled, Spare'],
      ['fault', 'Gi1/0/4: fault, Meeting room'],
      ['expected', 'Gi1/0/5: no link, expected up, Access point floor 1'],
      ['unknown', 'Gi1/0/6: not monitored'],
    ]);
    expect(told('Te1/1/1')).toEqual(['absent', 'Te1/1/1: no module']);
  });

  it('never tells two states by their colour alone', () => {
    render(<SwitchPanel {...panelProps(loadFixture('states'), { expectedUp: 'expected' })} />);
    const { background } = createTheme().colors;
    const backgrounds = ['none', background.primary, background.canvas].map((color) => color.toLowerCase());
    // What is left of the drawing in black and white: filled or not, the outline, and the marks.
    const shape = (name: string) => {
      const port = screen.getByTestId(`port-${name}`);
      const { fill, strokeWidth, strokeDasharray } = getComputedStyle(port.querySelector('rect')!);
      const marks = [...port.querySelectorAll('[data-mark]')].map((m) => m.getAttribute('data-mark'));
      return JSON.stringify([backgrounds.includes(fill), strokeWidth, strokeDasharray, marks]);
    };
    const names = [...[1, 2, 3, 4, 5, 6].map((n) => `Gi1/0/${n}`), 'Te1/1/1'];
    expect(new Set(names.map(shape)).size).toBe(names.length);
  });

  it('tells the state of a lane and of a port without place', () => {
    render(<SwitchPanel {...panelProps(loadFixture('states'))} />);
    expect([1, 2, 3, 4].map((n) => screen.getByTestId(`port-Te1/1/2/${n}`).getAttribute('data-state'))).toEqual([
      ...['up', 'down', 'disabled', 'fault'],
    ]);
    const unplaced = screen.getByTestId('port-Uplink to core');
    expect(unplaced).toHaveAttribute('data-state', 'fault');
    expect(unplaced).toHaveAttribute('aria-label', 'Uplink to core: fault');
  });

  it('colours the active ports by the column that a variable chooses', () => {
    const fill = (view: string, name: string) => {
      const { unmount } = draw('quick-start', { valueFields: ['$view'] }, { view: [view] });
      const rect = screen.getByTestId(`port-${name}`).querySelector('rect')!;
      const colour = rect.style.fill;
      unmount();
      return colour;
    };
    expect(fill('vlan', 'Gi1/0/1')).not.toBe('');
    expect(fill('vlan', 'Gi1/0/1')).not.toBe(fill('vlan', 'Gi1/0/4'));
    expect(fill('vlan', 'Gi1/0/2')).toBe('');
    expect(fill('description', 'Gi1/0/1')).not.toBe(fill('vlan', 'Gi1/0/1'));
  });

  it('marks the VLAN of a port without link with a band', () => {
    draw('quick-start', { valueFields: ['vlan'] });
    const bands = (name: string) => screen.getByTestId(`port-${name}`).querySelectorAll('[data-mark="band"]').length;
    expect([bands('Gi1/0/1'), bands('Gi1/0/2'), bands('Gi1/0/3')]).toEqual([0, 1, 0]);
  });

  describe('badges', () => {
    const PORTS = [
      'device,port,status,poe_status',
      ...['sw-01,Gi1/0/1,1,3', 'sw-01,Gi1/0/2,1,4', 'sw-01,Gi1/0/3,2,2', 'sw-01,Gi1/0/4,1,'],
      ...['sw-01,Te1/1/1,1,', 'sw-01,Gi1/1/1,6,', 'sw-01,Te1/1/2/1,1,', 'sw-01,Te1/1/2/2,1,', 'sw-01,Po1,1,'],
    ].join('\n');
    const drawAlerts = (...alerts: string[]) => {
      const table = csvToFrame(['alertname,device,port,severity', ...alerts].join('\n'), 'B');
      return render(<SwitchPanel {...panelProps([csvToFrame(PORTS, 'A'), table])} />);
    };
    const mark = (name: string, kind: string) =>
      kind === 'alert'
        ? document.querySelector(`[data-alerts-of="${name}"]`)
        : screen.getByTestId(`port-${name}`).querySelector(`[data-mark="${kind}"]`);

    it('counts the alerts of a port, and tells when one is critical', () => {
      drawAlerts('LinkFlap,sw-01,Gi1/0/1,warning', 'Errors,sw-01,Gi1/0/1,critical', 'Errors,sw-01,Gi1/0/3,warning');
      expect(mark('Gi1/0/1', 'alert')).toHaveTextContent('2');
      expect(mark('Gi1/0/1', 'alert')).toHaveAttribute('data-critical', 'true');
      expect(mark('Gi1/0/3', 'alert')).toHaveAttribute('data-critical', 'false');
      expect(mark('Gi1/0/4', 'alert')).toBeNull();
      expect(screen.getByTestId('port-Gi1/0/1')).toHaveAttribute(
        'aria-label',
        'Gi1/0/1: link up, 2 alerts: LinkFlap, Errors'
      );
    });

    it('leaves the state of the port as it is', () => {
      drawAlerts('Errors,sw-01,Gi1/0/3,critical');
      expect(screen.getByTestId('port-Gi1/0/3')).toHaveAttribute('data-state', 'down');
    });

    it('shows on a cage the alert of another interface of the same place', () => {
      drawAlerts('Errors,sw-01,Gi1/1/1,warning');
      expect(mark('Te1/1/1', 'alert')).toHaveTextContent('1');
    });

    it('has no number on a lane, where there is no room for it', () => {
      drawAlerts('Errors,sw-01,Te1/1/2/2,warning');
      expect(mark('Te1/1/2/2', 'alert')).toHaveTextContent('');
      expect(mark('Te1/1/2/1', 'alert')).toBeNull();
    });

    it('draws a bolt on the ports that deliver PoE, and another one in fault', () => {
      drawAlerts();
      expect(mark('Gi1/0/1', 'poe')).toHaveAttribute('data-poe', 'delivering');
      expect(mark('Gi1/0/2', 'poe')).toHaveAttribute('data-poe', 'fault');
      expect(mark('Gi1/0/3', 'poe')).toBeNull();
    });
  });

  it('says that a colour field is missing', async () => {
    draw('quick-start', { valueFields: ['laod'] });
    fireEvent.mouseEnter(screen.getByTestId('issues'));
    expect(await screen.findByTestId('issues-list')).toHaveTextContent('No column "laod" to colour the ports');
  });

  it.each([null, 'x', 5, { a: 1 }, ['a', 3, null]])(
    'draws every port whatever the shape of an option edited by hand, such as %j',
    (value) => {
      const count = portNames(draw('stack').container).length;
      for (const option of [...Object.keys(DEFAULT_OPTIONS), 'portSize']) {
        cleanup();
        // The lists of names keep their valid items: "a" is then the only switch to draw.
        if (option !== 'devices' || !Array.isArray(value)) {
          expect([option, portNames(draw('stack', { [option]: value }).container).length]).toEqual([option, count]);
        }
      }
    }
  );

  it('follows the options of the layout', () => {
    draw('stack', { hidden: ['Gi*'], showManagement: false });
    expect(portNames()).toHaveLength(12);
  });

  it('draws the switches that a variable chooses, with ports of the size of the options', () => {
    draw('breakout', { devices: ['$device'], portSize: 40 }, { device: ['junos', 'eos'] });
    expect(screen.getAllByTestId(/^device-(?!alerts)/).map((d) => d.dataset.testid)).toEqual([
      'device-junos',
      'device-eos',
    ]);
    expect(screen.getByTestId('port-Ethernet1').querySelector('rect')).toHaveAttribute('width', '38');
  });

  it('says that the data have none of the switches of the options', () => {
    draw('quick-start', { devices: ['sw-none'] });
    expect(screen.getByTestId('switch-empty')).toHaveTextContent('No ports for 1 switch of the options (sw-none).');
  });

  it('explains what is expected when the data has no port column', () => {
    render(<SwitchPanel {...panelProps([csvToFrame('rack\nR1\n', 'A')])} />);
    expect(screen.getByTestId('switch-empty')).toHaveTextContent('No table with a port column');
  });

  it('keeps the defaults for the options that the saved panel does not have', () => {
    const props = panelProps(loadFixture('quick-start'));
    render(<SwitchPanel {...props} options={{ tooltip: true } as typeof props.options} />);
    expect(portNames()).toHaveLength(5);
  });
});

describe('list of the data problems', () => {
  it('warns with the number of problems, and tells them first', async () => {
    draw('noise');
    const button = screen.getByTestId('issues');
    expect(button).toHaveAttribute('aria-label', '2 data problems');
    fireEvent.mouseEnter(button);
    const items = within(await screen.findByTestId('issues-list')).getAllByRole('listitem');
    expect(items.map((i) => i.textContent)).toEqual([
      expect.stringContaining('more than one row'),
      expect.stringContaining('no position'),
      expect.stringContaining('9 interfaces without a port'),
    ]);
  });

  it('does not warn about what is left out on purpose', () => {
    draw('stack');
    expect(screen.getByTestId('issues')).toHaveAttribute('aria-label', 'About the data');
    expect(screen.getByTestId('issues')).toHaveAttribute('data-level', 'info');
  });

  it('is not there when there is nothing to tell', () => {
    draw('quick-start');
    expect(screen.queryByTestId('issues')).toBeNull();
  });
});

describe('legend and summary', () => {
  const legend = () => screen.getByTestId('legend');
  const items = () =>
    within(legend())
      .getAllByRole('listitem')
      .map((item) => item.textContent);

  it('counts the ports by state', () => {
    draw('states', { expectedUp: 'expected' });
    expect(items()).toEqual([
      ...['15 link up', '8 no link', '2 disabled', '3 fault', '2 no link, expected up', '1 no module'],
      '1 not monitored',
    ]);
  });

  it('gives the key of the colours', () => {
    draw('views', { valueFields: ['vlan'] });
    expect(legend()).toHaveTextContent('vlan');
    expect(items().slice(-4)).toEqual(['10', '20', '30', 'trunk']);
  });

  it('shortens a long key, and tells how many values are left out', () => {
    const rows = Array.from({ length: 30 }, (_, i) => `${i + 1},up,${100 + i}`);
    render(
      <SwitchPanel
        {...panelProps([csvToFrame(['port,status,vlan', ...rows].join('\n'), 'A')], { valueFields: ['vlan'] })}
      />
    );
    expect(items().slice(-2)).toEqual(['119', '+10 more']);
  });

  it('sums up each switch next to its name, with its own alerts', () => {
    draw('alerts');
    expect(screen.getByTestId('summary-sw-hq-03')).toHaveTextContent('11 up · 4 free · 4 in alert');
    expect(screen.getByTestId('device-alerts-sw-hq-03')).toHaveTextContent('HighTemperature, AggregateDegraded (Po1)');
  });

  it('can be left out, but not the alerts of the switch', () => {
    draw('alerts', { showLegend: false, showSummary: false });
    expect(screen.queryByTestId('legend')).toBeNull();
    expect(screen.queryByTestId('summary-sw-hq-03')).toBeNull();
    expect(screen.getByTestId('device-alerts-sw-hq-03')).toBeInTheDocument();
  });
});

describe('port label', () => {
  it('shows the value, and nothing where it does not fit', () => {
    draw('views', { label: 'vlan' });
    expect(screen.getByTestId('port-Gi1/0/1')).toHaveTextContent('10');
    draw('quick-start', { label: 'none' });
    expect(screen.getAllByTestId('port-Gi1/0/1')[1]).toHaveTextContent('');
  });

  it('reads the labels of the series that the template names', () => {
    const labels = { instance: 'sw-01', ifName: '1', rack: 'R1' };
    render(<SwitchPanel {...panelProps([series('ifOperStatus', labels, 1)], { labelTemplate: '{rack}' })} />);
    expect(screen.getByTestId('port-1')).toHaveTextContent('R1');
  });
});
