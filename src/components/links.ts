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

const addressOf = ({ title, href }: LinkModel) => `${title}\n${href}`;

const linkKey = ({ title, url }: { title: string; url: string }) => `${title}\n${url}`;

/** The table with its port and its switch under these names, which the links use: ${__data.fields.port}. */
function linkFrame({ frame, port, device }: PortsTable): DataFrame {
  const names = new Set(frame.fields.map((f) => f.name));
  const alias = (name: string, field: Field | undefined) => (field && !names.has(name) ? [{ ...field, name }] : []);
  return { ...frame, fields: [...frame.fields, ...alias('port', port), ...alias('device', device)] };
}

const ownLinks = ({ config }: Field, inherited: Set<string>) =>
  (config.links ?? []).filter((link) => !inherited.has(linkKey(link)));

/** Tells whether the ports have links. Those of the column of the switch are for its name. */
export const hasLinks = (table: PortsTable | undefined, defaults: DataLink[] = []): boolean =>
  defaults.length > 0 || !!table?.frame.fields.some((field) => field !== table.device && field.config.links?.length);

/** Links of a row, each of the fields with those to build from it, without the ones that lead to the same place. */
function resolveLinks(
  frame: DataFrame,
  row: number,
  wanted: Array<{ field: Field; links: DataLink[] }>,
  { replaceVariables, timeZone }: LinkContext
): LinkModel[] {
  const found = wanted.flatMap(({ field, links }) => {
    const linked = { ...field, config: { ...field.config, links } };
    return getLinksSupplier(frame, linked, {}, replaceVariables, timeZone)({ valueRowIndex: row });
  });
  return [...new Map(found.map((link) => [addressOf(link), link])).values()];
}

/**
 * Data links of a port. Those of the defaults are taken once, from the port, then those that an override sets on a
 * column. Built here and not by the fields: they are lost on the columns made of series.
 */
export function portLinks(table: PortsTable, row: number, context: LinkContext): LinkModel[] {
  const { defaults = [] } = context;
  const frame = linkFrame(table);
  const inherited = new Set(defaults.map(linkKey));
  const own = table.frame.fields
    .filter((field) => field !== table.device)
    .map((field) => ({ field, links: ownLinks(field, inherited) }));
  return resolveLinks(frame, row, [{ field: table.port, links: defaults }, ...own], context);
}

/** Ports whose links are compared, over the whole switch: building the links of all of them would take too long. */
const COMPARED = 4;

/**
 * Data links of a switch, from the rows of its ports: those that an override sets on its column, then those of the
 * defaults that lead to the same place from all its ports, such as a dashboard of the switch. The series of a monitoring
 * have no column to set a link on.
 */
export function deviceLinks(table: PortsTable, rows: number[], context: LinkContext): LinkModel[] {
  if (rows.length === 0) {
    return [];
  }
  const { defaults = [] } = context;
  const frame = linkFrame(table);
  const { device, port } = table;
  const own = device ? [{ field: device, links: ownLinks(device, new Set(defaults.map(linkKey))) }] : [];
  const compared = Array.from(
    { length: COMPARED },
    (_, i) => rows[Math.round((i * (rows.length - 1)) / (COMPARED - 1))]
  );
  const [first, ...others] = [...new Set(compared)].map((row) =>
    defaults.length === 0 ? [] : resolveLinks(frame, row, [{ field: port, links: defaults }], context)
  );
  const same = first.filter((link) => others.every((links) => links.some((l) => addressOf(l) === addressOf(link))));
  return [...resolveLinks(frame, rows[0], own, context), ...same];
}

/** Follows a link as Grafana does: its own handler, a new tab, the Grafana router, or a plain navigation. */
export function followLink(link: LinkModel, event: React.MouseEvent | React.KeyboardEvent) {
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
