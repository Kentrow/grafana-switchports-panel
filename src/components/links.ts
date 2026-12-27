import React from 'react';
import {
  DataFrame,
  DataLink,
  Field,
  getLinksSupplier,
  InterpolateFunction,
  LinkModel,
  locationUtil,
} from '@grafana/data';
import { locationService } from '@grafana/runtime';
import { PortsTable } from '../data/mapping';

export interface LinkContext {
  /** Links of the field config, that Grafana copies on every field. */
  defaults: DataLink[] | undefined;
  replaceVariables: InterpolateFunction;
  timeZone: string;
}

const linkKey = ({ title, url }: { title: string; url: string }) => `${title}\n${url}`;

/** The table with its port and its switch under these names, which the links use: ${__data.fields.port}. */
function linkFrame({ frame, port, device }: PortsTable): DataFrame {
  const names = new Set(frame.fields.map((f) => f.name));
  const alias = (name: string, field: Field | undefined) => (field && !names.has(name) ? [{ ...field, name }] : []);
  return { ...frame, fields: [...frame.fields, ...alias('port', port), ...alias('device', device)] };
}

const ownLinks = ({ config }: Field, inherited: Set<string>) =>
  (config.links ?? []).filter((link) => !inherited.has(linkKey(link)));

/** Tells whether the ports have links, to show it with the pointer. */
export const hasLinks = (table: PortsTable | undefined, defaults: DataLink[] = []): boolean =>
  defaults.length > 0 || !!table?.frame.fields.some((field) => field.config.links?.length);

/**
 * Data links of a port. Those of the defaults are taken once, from the port, then those that an override sets on a
 * column. Built here and not by the fields: they are lost on the columns made of series.
 */
export function portLinks(
  table: PortsTable,
  row: number,
  { defaults = [], replaceVariables, timeZone }: LinkContext
): LinkModel[] {
  const frame = linkFrame(table);
  const inherited = new Set(defaults.map(linkKey));
  const wanted = [
    { field: table.port, links: defaults },
    ...frame.fields.map((field) => ({ field, links: ownLinks(field, inherited) })),
  ];
  const found = wanted.flatMap(({ field, links }) => {
    const linked = { ...field, config: { ...field.config, links } };
    return getLinksSupplier(frame, linked, {}, replaceVariables, timeZone)({ valueRowIndex: row });
  });
  return [...new Map(found.map((link) => [`${link.title}\n${link.href}`, link])).values()];
}

/** Follows a link as Grafana does: its own handler, a new tab, the Grafana router, or a plain navigation. */
export function followLink(link: LinkModel, event: React.MouseEvent) {
  if (link.onClick) {
    link.onClick(event);
  } else if (link.target === '_blank') {
    window.open(link.href, '_blank', 'noopener,noreferrer');
  } else {
    const url = locationUtil.stripBaseFromUrl(link.href);
    if (url.startsWith('/')) {
      locationService.push(url);
    } else {
      window.location.assign(link.href);
    }
  }
}
