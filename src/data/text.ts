export function toText(raw: unknown): string | undefined {
  if (raw === null || raw === undefined) {
    return undefined;
  }
  const text = (typeof raw === 'string' ? raw : String(raw)).trim();
  return text === '' ? undefined : text;
}

export function toNumber(raw: unknown): number | undefined {
  const text = toText(raw);
  const n = Number(text);
  return text !== undefined && Number.isFinite(n) ? n : undefined;
}

/** Booleans, also as text and as the TruthValue of SNMP, where 2 means false. */
export function toBoolean(raw: unknown): boolean | undefined {
  const text = toText(raw)?.toLowerCase();
  if (text === undefined) {
    return undefined;
  }
  if (['true', '1', 'yes', 'y'].includes(text)) {
    return true;
  }
  return ['false', '0', '2', 'no', 'n'].includes(text) ? false : undefined;
}
