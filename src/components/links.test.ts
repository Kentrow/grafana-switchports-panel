import { DataLink, LinkModel } from '@grafana/data';
import { locationService } from '@grafana/runtime';
import { csvToFrame } from '../testing/fixtures';
import { followLink, portLinks } from './links';
import { findPortsTable } from '../data/mapping';

const link = (title: string, url: string): DataLink => ({ title, url });
const PORT = link('Port', '/d/port?device=${__data.fields.device}&port=${__data.fields.port}');

/** The part of the template service that the links use: the columns of the row. */
const replaceVariables: Parameters<typeof portLinks>[2]['replaceVariables'] = (text, scopedVars) =>
  text.replace(/\$\{__data\.fields\.(\w+)\}/g, (_match, name) => {
    const { frame, rowIndex } = scopedVars!.__dataContext!.value;
    return String(frame.fields.find((f: { name: string }) => f.name === name)?.values[rowIndex!] ?? '?');
  });

const linksOf = (csv: string, row: number, defaults: DataLink[], own: Record<string, DataLink[]> = {}) => {
  const frame = csvToFrame(csv, 'A');
  // Grafana copies the links of the defaults on every field.
  const fields = frame.fields.map((f) => ({ ...f, config: { links: [...defaults, ...(own[f.name] ?? [])] } }));
  const { table } = findPortsTable([{ ...frame, fields }], { frames: {}, columns: {} });
  return portLinks(table!, row, { defaults, replaceVariables, timeZone: 'utc' }).map((l) => [l.title, l.href]);
};

describe('portLinks', () => {
  it('gives the links of the defaults once, with the values of the row', () => {
    expect(linksOf('device,port,speed\nsw-01,1,10\nsw-02,2,10\n', 1, [PORT])).toEqual([
      ['Port', '/d/port?device=sw-02&port=2'],
    ]);
  });

  it('knows the port and the device whatever the names of their columns', () => {
    expect(linksOf('instance,ifName\nsw-01,Gi1\n', 0, [PORT])).toEqual([['Port', '/d/port?device=sw-01&port=Gi1']]);
  });

  it('adds the links that an override sets on a column', () => {
    const neighbour = link('Neighbour', '/d/switch?device=${__data.fields.lldp}');
    expect(linksOf('device,port,lldp\nsw-01,1,sw-09\n', 0, [PORT], { lldp: [neighbour] })).toEqual([
      ['Port', '/d/port?device=sw-01&port=1'],
      ['Neighbour', '/d/switch?device=sw-09'],
    ]);
  });

  it('is empty without links', () => {
    expect(linksOf('device,port\nsw-01,1\n', 0, [])).toEqual([]);
  });
});

describe('followLink', () => {
  const model = (rest: Partial<LinkModel>): LinkModel => ({
    title: '',
    href: '',
    target: '_self',
    origin: {},
    ...rest,
  });
  const event = {} as React.MouseEvent;

  it('goes through the router of Grafana for one of its pages', () => {
    const push = jest.spyOn(locationService, 'push').mockImplementation(() => {});
    followLink(model({ href: '/d/port?port=1' }), event);
    expect(push).toHaveBeenCalledWith('/d/port?port=1');
  });

  it('opens a new tab when the link asks for it', () => {
    const open = jest.spyOn(window, 'open').mockReturnValue(null);
    followLink(model({ href: 'https://example.com', target: '_blank' }), event);
    expect(open).toHaveBeenCalledWith('https://example.com', '_blank', 'noopener,noreferrer');
  });

  it('lets a link with its own handler do its work', () => {
    const onClick = jest.fn();
    followLink(model({ onClick }), event);
    expect(onClick).toHaveBeenCalledWith(event);
  });
});
