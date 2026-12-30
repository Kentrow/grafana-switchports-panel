import React from 'react';
import { act, fireEvent, render, screen, within } from '@testing-library/react';
import { DataFrame, DataLink } from '@grafana/data';
import { locationService } from '@grafana/runtime';
import { csvToFrame, loadFixture } from '../testing/fixtures';
import { panelProps } from '../testing/panel';
import { series } from '../testing/series';
import { SwitchPortsOptions } from '../types';
import { Faceplate } from './Faceplate';
import { SwitchPanel } from './SwitchPanel';

// Counts the renders of the front panels, to check that hovering does not draw them again.
jest.mock('./Faceplate', () => {
  const actual = jest.requireActual('./Faceplate');
  return { ...actual, Faceplate: jest.fn(actual.Faceplate.type) };
});

const shape = (name: string) => screen.getByTestId(`port-${name}`).querySelector('rect')!;
const hover = (name: string) => fireEvent.mouseMove(shape(name));
const draw = (frames: DataFrame[], options: Partial<SwitchPortsOptions> = {}, links?: DataLink[]) =>
  render(<SwitchPanel {...panelProps(frames, options, {}, { fieldConfig: { defaults: { links }, overrides: [] } })} />);
/** Rows of the card, by title. */
const card = () =>
  Object.fromEntries(
    within(screen.getByTestId('port-card'))
      .getAllByRole('row')
      .map((row) => [row.querySelector('th')!.textContent, row.querySelector('td')!.textContent])
  );

describe('port card', () => {
  it('tells what is known of the port, then the other columns', () => {
    draw(loadFixture('views'), { valueFields: ['load'] });
    hover('Te1/1/1');
    expect(screen.getByTestId('port-card')).toHaveTextContent('Te1/1/1');
    expect(screen.getByTestId('port-card')).toHaveTextContent('Link up');
    expect(card()).toEqual({
      ...{ Description: 'Uplink sw-core-01', 'Admin status': 'up', Speed: '10 Gb/s', load: '0.610' },
      ...{ VLAN: 'trunk', Aggregate: 'Po1', lldp_neighbour: 'sw-core-01' },
    });
  });

  it('gives the PoE state in words, and the text of a fault', () => {
    draw([csvToFrame('port,status,poe_status\n1,err-disabled,4\n2,up,2\n', 'A')]);
    hover('1');
    expect(card()).toEqual({ Status: 'err-disabled', PoE: 'fault' });
    hover('2');
    expect(card()).toEqual({ PoE: 'searching' });
  });

  it('gives the long name, unless it is already the name of the port', () => {
    draw([csvToFrame('port,ifDescr\nGi1/0/1,GigabitEthernet1/0/1\nGigabitEthernet1/0/2,GigabitEthernet1/0/2\n', 'A')]);
    hover('Gi1/0/1');
    expect(card()).toEqual({ 'Full name': 'GigabitEthernet1/0/1' });
    hover('GigabitEthernet1/0/2');
    expect(screen.getByTestId('port-card')).not.toHaveTextContent('Full name');
  });

  it('lists the other interfaces of the same place', () => {
    draw(loadFixture('shared-cages'));
    hover('Te1/1/1');
    expect(card()['Same place']).toBe('Fo1/1/1 (no link), Gi1/1/1 (no link)');
  });

  it('names the alerts, with their severity', () => {
    draw(loadFixture('alerts'));
    hover('Gi1/0/7');
    expect(
      within(screen.getByTestId('port-card-alerts'))
        .getAllByRole('listitem')
        .map((i) => i.textContent)
    ).toEqual(['InputErrors · warning', 'HighLoad · critical']);
  });

  it('shows a label of the series that Card columns asks for', () => {
    const labels = { instance: 'sw-01', ifName: '1', neighbour: 'sw-02', job: 'snmp' };
    draw([series('ifOperStatus', labels, 1)], { cardColumns: ['neighbour'] });
    hover('1');
    expect(card()).toEqual({ neighbour: 'sw-02' });
  });

  it('follows the pointer without drawing the switch again, and leaves with it', () => {
    draw(loadFixture('views'));
    const renders = jest.mocked(Faceplate).mock.calls.length;
    hover('Gi1/0/1');
    hover('Gi1/0/2');
    expect(screen.getByTestId('port-card')).toHaveTextContent('Gi1/0/2');
    fireEvent.mouseMove(screen.getByTestId('band'));
    expect(screen.queryByTestId('port-card')).toBeNull();
    expect(jest.mocked(Faceplate).mock.calls.length).toBe(renders);
  });

  it('is there for a port without place', () => {
    draw(loadFixture('states'));
    fireEvent.mouseMove(screen.getByTestId('port-Uplink to core'));
    expect(screen.getByTestId('port-card')).toHaveTextContent('Uplink to core');
  });

  it('gives way to the tooltip of the browser when the option is off', () => {
    draw(loadFixture('views'), { tooltip: false });
    hover('Gi1/0/1');
    expect(screen.queryByTestId('port-card')).toBeNull();
    expect(screen.getByTestId('port-Gi1/0/1').querySelector('title')).toHaveTextContent('Gi1/0/1: link up');
  });
});

describe('data links', () => {
  const DETAILS = { title: 'Details', url: '/d/port' };

  it('follows the only link on click', () => {
    const push = jest.spyOn(locationService, 'push').mockImplementation(() => {});
    draw(loadFixture('views'), {}, [DETAILS]);
    fireEvent.click(shape('Gi1/0/1'));
    expect(push).toHaveBeenCalledWith('/d/port');
  });

  it('opens a menu when there are several, instead of the card', () => {
    draw(loadFixture('views'), {}, [DETAILS, { title: 'Switch', url: '/d/switch' }]);
    hover('Gi1/0/1');
    fireEvent.click(shape('Gi1/0/1'));
    expect(screen.getAllByRole('menuitem').map((i) => i.textContent)).toEqual(['Details', 'Switch']);
    expect(screen.queryByTestId('port-card')).toBeNull();
  });

  it('does nothing on a click beside the ports', () => {
    const push = jest.spyOn(locationService, 'push').mockClear();
    draw(loadFixture('views'), {}, [DETAILS]);
    fireEvent.click(screen.getByTestId('band'));
    expect(push).not.toHaveBeenCalled();
  });
});

describe('highlight', () => {
  const emphasis = (name: string) => screen.getByTestId(`port-${name}`).getAttribute('data-emphasis');
  const highlight = (fixture: string, ports: string[], options: Partial<SwitchPortsOptions> = {}) =>
    render(<SwitchPanel {...panelProps(loadFixture(fixture), options, { port: ports })} />);

  it('marks the ports of the variable, and fades the others', () => {
    highlight('views', ['Gi1/0/3', 'Te1/1/*']);
    expect(['Gi1/0/3', 'Te1/1/1', 'Gi1/0/4'].map(emphasis)).toEqual(['highlight', 'highlight', 'dim']);
    const marked = [...document.querySelectorAll('[data-mark="highlight"]')].map((m) => m.closest('[data-port]'));
    expect(marked).toHaveLength(5);
  });

  it('leaves the panel as it is without the variable, or when it has none of the ports', () => {
    const { unmount } = highlight('views', ['Gi9/0/9']);
    expect([emphasis('Gi1/0/3'), screen.queryByTestId('clear-highlight')]).toEqual([null, null]);
    unmount();
    highlight('views', ['Gi1/0/3'], { highlightVariable: '$other' });
    expect(emphasis('Gi1/0/3')).toBeNull();
  });

  it('reaches the lanes, the management port and the ports without place', () => {
    highlight('breakout', ['nx-os:Ethernet1/49/2']);
    expect(['Ethernet1/49/2', 'Ethernet1/49/1', 'mgmt0'].map(emphasis)).toEqual(['highlight', 'dim', 'dim']);
    highlight('states', ['Uplink*']);
    expect(emphasis('Uplink to core')).toBe('highlight');
  });

  it('is cleared by its button, which names the port', () => {
    const partial = jest.spyOn(locationService, 'partial').mockImplementation(() => {});
    highlight('views', ['Gi1/0/3']);
    const button = screen.getByTestId('clear-highlight');
    expect(button).toHaveTextContent('Gi1/0/3');
    fireEvent.click(button);
    expect(partial).toHaveBeenCalledWith({ 'var-port': '' }, true);
  });
});

describe('aggregates', () => {
  const peers = () => [...document.querySelectorAll('[data-peer]')].map((p) => p.getAttribute('data-port'));

  it('marks the other members of the aggregate under the pointer, without drawing the switch again', () => {
    draw(loadFixture('views'), { tooltip: false });
    const renders = jest.mocked(Faceplate).mock.calls.length;
    hover('Te1/1/1');
    expect(peers()).toEqual(['Te1/1/2']);
    hover('Gi1/0/1');
    expect(peers()).toEqual([]);
    expect(jest.mocked(Faceplate).mock.calls.length).toBe(renders);
  });
});

describe('keyboard', () => {
  const DETAILS = { title: 'Details', url: '/d/port' };
  const port = (name: string) => screen.getByTestId(`port-${name}`);
  const focused = () => document.activeElement?.getAttribute('data-port');
  const focus = (name: string) => act(() => port(name).focus());
  const press = (key: string) => fireEvent.keyDown(document.activeElement!, { key });
  const stops = () =>
    [...document.querySelectorAll('[data-port][tabindex="0"]')].map((p) => p.getAttribute('data-port'));

  it('makes one stop of all the ports, which stays on the last one visited', () => {
    const { rerender } = draw(loadFixture('stack'));
    expect(stops()).toEqual(['Gi0/0']);
    focus('Gi1/0/1');
    press('ArrowRight');
    expect([focused(), stops()]).toEqual(['Gi1/0/3', ['Gi1/0/3']]);
    // A refresh of the data does not move it.
    rerender(<SwitchPanel {...panelProps(loadFixture('stack'))} />);
    expect([focused(), stops()]).toEqual(['Gi1/0/3', ['Gi1/0/3']]);
  });

  it('gives the stop to another port when its own is not drawn any more', () => {
    const { rerender } = draw(loadFixture('stack'));
    focus('Te1/1/1');
    rerender(<SwitchPanel {...panelProps(loadFixture('stack'), { hidden: ['Te*'] })} />);
    expect(stops()).toEqual(['Gi0/0']);
  });

  it('moves with the arrow keys, Home and End, and shows the card of the port', () => {
    draw(loadFixture('stack'));
    focus('Gi1/0/1');
    const way = ['ArrowDown', 'End', 'ArrowUp', 'ArrowRight', 'Home'].map((key) => {
      press(key);
      return focused();
    });
    expect(way).toEqual(['Gi1/0/2', 'Te1/1/4', 'Te1/1/3', 'Te1/1/3', 'Gi0/0']);
    expect(screen.getByTestId('port-card')).toHaveTextContent('Gi0/0');
  });

  it('marks the aggregate of the port that has the focus', () => {
    draw(loadFixture('views'));
    focus('Te1/1/1');
    expect(port('Te1/1/2')).toHaveAttribute('data-peer');
  });

  it('closes the card with Escape, then leaves the key to Grafana', () => {
    const outside = jest.fn();
    render(
      <div onKeyDown={(event) => outside(event.key)}>
        <SwitchPanel {...panelProps(loadFixture('views'))} />
      </div>
    );
    focus('Gi1/0/1');
    press('Escape');
    expect([screen.queryByTestId('port-card'), outside.mock.calls.length]).toEqual([null, 0]);
    press('Escape');
    expect(outside).toHaveBeenCalledWith('Escape');
  });

  it('follows the only link with Enter or Space', () => {
    const push = jest.spyOn(locationService, 'push').mockImplementation(() => {});
    push.mockClear();
    draw(loadFixture('views'), {}, [DETAILS]);
    expect(port('Gi1/0/1')).toHaveAttribute('role', 'button');
    focus('Gi1/0/1');
    press('Enter');
    press(' ');
    expect(push.mock.calls).toEqual([['/d/port'], ['/d/port']]);
  });

  it('opens the menu of several links, and comes back to the port once closed', () => {
    draw(loadFixture('views'), {}, [DETAILS, { title: 'Other', url: '/d/other' }]);
    focus('Gi1/0/1');
    press('Enter');
    expect(screen.getAllByRole('menuitem')).toHaveLength(2);
    fireEvent.keyDown(screen.getAllByRole('menuitem')[0], { key: 'Escape' });
    expect(screen.queryByRole('menuitem')).toBeNull();
    expect(focused()).toBe('Gi1/0/1');
  });

  it('closes the menu with an Escape that comes before the menu has the focus', () => {
    draw(loadFixture('views'), {}, [DETAILS, { title: 'Other', url: '/d/other' }]);
    focus('Gi1/0/1');
    press('Enter');
    fireEvent.keyDown(port('Gi1/0/1'), { key: 'Escape' });
    expect(screen.queryByRole('menuitem')).toBeNull();
  });

  it('leaves alone the ports that have neither a card nor a link', () => {
    draw(loadFixture('views'), { tooltip: false });
    expect(stops()).toEqual([]);
    expect(port('Gi1/0/1')).not.toHaveAttribute('tabindex');
  });

  it('keeps the card at the pointer when a click gives the focus', () => {
    draw(loadFixture('views'));
    fireEvent.mouseMove(shape('Gi1/0/1'), { clientX: 50, clientY: 40 });
    const place = () => screen.getByTestId('port-card').parentElement!.style.left;
    const before = place();
    fireEvent.mouseDown(shape('Gi1/0/1'));
    focus('Gi1/0/1');
    expect(place()).toBe(before);
  });
});

describe('new data', () => {
  const port = (name: string) => screen.getByTestId(`port-${name}`);
  const focused = () => document.activeElement?.getAttribute('data-port');
  const focus = (name: string) => act(() => port(name).focus());
  const table = (...rows: string[]) => [csvToFrame(['device,port,status,lag,description', ...rows].join('\n'), 'A')];
  const row = (name: string, device = 'sw-01', lag = '') => `${device},${name},up,${lag},${device} ${name}`;
  const START = ['Gi1/0/1', 'Gi1/0/2', 'Gi1/0/3', 'Gi1/0/4'].map((name) => row(name));
  /** Draws a table, and gives what replaces it by another one, as a refresh does. */
  const refreshing = (rows: string[], options: Partial<SwitchPortsOptions> = {}) => {
    const { rerender } = render(<SwitchPanel {...panelProps(table(...rows), options)} />);
    return (next: string[]) => rerender(<SwitchPanel {...panelProps(table(...next), options)} />);
  };

  it('keeps the card on the port that has the focus when a row before it goes', () => {
    const refresh = refreshing(START);
    focus('Gi1/0/3');
    refresh(START.filter((_, i) => i !== 1));
    expect([focused(), card().Description]).toEqual(['Gi1/0/3', 'sw-01 Gi1/0/3']);
  });

  it('keeps the card on the port under the pointer when the rows come in another order, or with a new one', () => {
    const refresh = refreshing(START);
    hover('Gi1/0/3');
    refresh([...START].reverse());
    expect(card().Description).toBe('sw-01 Gi1/0/3');
    refresh([row('Gi1/0/5'), ...START]);
    expect(card().Description).toBe('sw-01 Gi1/0/3');
  });

  it('tells apart the ports of the same name on two switches', () => {
    const refresh = refreshing([row('Gi1/0/1'), row('Gi1/0/2'), row('Gi1/0/2', 'sw-02')]);
    const second = within(screen.getByTestId('device-sw-02')).getByTestId('port-Gi1/0/2');
    act(() => second.focus());
    refresh([row('Gi1/0/2'), row('Gi1/0/2', 'sw-02')]);
    expect(card().Description).toBe('sw-02 Gi1/0/2');
  });

  it('tells apart the ports that only their number tells apart', () => {
    const frames = (...rows: string[]) => [csvToFrame(['port,number,description', ...rows].join('\n'), 'A')];
    const ROWS = ['AP,1,one', 'AP,2,two', 'AP,3,three'];
    const { rerender } = render(<SwitchPanel {...panelProps(frames(...ROWS))} />);
    act(() => screen.getAllByTestId('port-AP')[2].focus());
    rerender(<SwitchPanel {...panelProps(frames(...ROWS.slice(1)))} />);
    expect(card().Description).toBe('three');
  });

  it('tells apart the ports of the same name and number on two members of a stack', () => {
    const frames = (...rows: string[]) => [csvToFrame(['port,member,number,description', ...rows].join('\n'), 'A')];
    const ROWS = ['AP,1,1,one', 'AP,2,1,two', 'AP,3,1,three'];
    const { rerender } = render(<SwitchPanel {...panelProps(frames(...ROWS))} />);
    act(() => screen.getAllByTestId('port-AP')[2].focus());
    rerender(<SwitchPanel {...panelProps(frames(...ROWS.slice(1)))} />);
    expect(card().Description).toBe('three');
  });

  it('keeps the focus on its port when the port is drawn at another place', () => {
    const refresh = refreshing([row('Gi1/0/1'), row('Gi1/0/2'), row('Gi2/0/1'), row('Gi2/0/2')]);
    focus('Gi2/0/2');
    // The first member of the stack is gone: the second one takes its place.
    refresh([row('Gi2/0/1'), row('Gi2/0/2')]);
    expect([focused(), card().Description]).toEqual(['Gi2/0/2', 'sw-01 Gi2/0/2']);
    // It is back, at the first place.
    refresh([row('Gi1/0/1'), row('Gi1/0/2'), row('Gi2/0/1'), row('Gi2/0/2')]);
    expect([focused(), card().Description]).toEqual(['Gi2/0/2', 'sw-01 Gi2/0/2']);
  });

  it('keeps the focus on a port without place', () => {
    const refresh = refreshing([...START, row('Uplink'), row('Backup'), row('Spare')]);
    focus('Backup');
    refresh([...START.slice(1), row('Backup'), row('Spare')]);
    expect([focused(), card().Description]).toEqual(['Backup', 'sw-01 Backup']);
  });

  it('closes the card of a port that is gone, and leaves it closed when the port is back', () => {
    const refresh = refreshing(START);
    hover('Gi1/0/3');
    refresh(START.filter((_, i) => i !== 2));
    expect(screen.queryByTestId('port-card')).toBeNull();
    refresh(START);
    expect(screen.queryByTestId('port-card')).toBeNull();
  });

  it('describes the port that takes the place of the one that has the focus', () => {
    const refresh = refreshing([...START, row('Te1/1/1')]);
    focus('Te1/1/1');
    refresh([...START, row('Fo1/1/1')]);
    expect([focused(), card().Description]).toEqual(['Fo1/1/1', 'sw-01 Fo1/1/1']);
  });

  it('leaves closed the card that Escape closed, and the focus where it is', () => {
    const refresh = refreshing([...START, row('Uplink'), row('Backup')]);
    focus('Backup');
    fireEvent.keyDown(document.activeElement!, { key: 'Escape' });
    refresh([...START, row('Backup')]);
    expect([focused(), screen.queryByTestId('port-card')]).toEqual(['Backup', null]);
  });

  it('leaves the card to the pointer when another port has the focus', () => {
    const refresh = refreshing([row('Gi1/0/1'), row('Gi2/0/1'), row('Gi2/0/2')]);
    focus('Gi2/0/2');
    hover('Gi2/0/1');
    refresh([row('Gi2/0/1'), row('Gi2/0/2')]);
    expect([focused(), card().Description]).toEqual(['Gi2/0/2', 'sw-01 Gi2/0/1']);
  });

  it('does not take the focus back once it has left the ports', () => {
    const refresh = refreshing([row('Gi1/0/1'), row('Gi2/0/1')]);
    focus('Gi2/0/1');
    act(() => port('Gi2/0/1').blur());
    refresh([row('Gi2/0/1')]);
    expect(document.activeElement).toBe(document.body);
  });

  it('keeps the marks of the aggregate on its ports', () => {
    const [first, second] = [row('Gi1/0/2', 'sw-01', 'Po1'), row('Gi1/0/3', 'sw-01', 'Po1')];
    const refresh = refreshing([row('Gi1/0/1'), first, second, row('Gi1/0/4')]);
    hover('Gi1/0/2');
    refresh([first, second, row('Gi1/0/4')]);
    const peers = [...document.querySelectorAll('[data-peer]')].map((p) => p.getAttribute('data-port'));
    expect(peers).toEqual(['Gi1/0/3']);
  });
});

describe('links of a switch', () => {
  const SWITCH = { title: 'Switch', url: '/d/switch' };

  it('makes a link of its name when there is one', () => {
    const push = jest.spyOn(locationService, 'push').mockImplementation(() => {});
    push.mockClear();
    draw(loadFixture('views'), {}, [SWITCH]);
    const name = screen.getByRole('link', { name: 'sw-hq-01' });
    expect(name).toHaveAttribute('href', '/d/switch');
    fireEvent.click(name);
    expect(push).toHaveBeenCalledWith('/d/switch');
  });

  it('opens a menu when there are several', () => {
    draw(loadFixture('views'), {}, [SWITCH, { title: 'NetBox', url: '/netbox' }]);
    fireEvent.click(screen.getByRole('button', { name: 'sw-hq-01' }));
    expect(screen.getAllByRole('menuitem').map((i) => i.textContent)).toEqual(['Switch', 'NetBox']);
  });

  it('leaves the name as a text without link', () => {
    draw(loadFixture('views'));
    expect(screen.getByRole('heading', { name: 'sw-hq-01' }).querySelector('a, button')).toBeNull();
  });
});
