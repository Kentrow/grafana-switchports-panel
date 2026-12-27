const patternOf = (value: string) => value.replace(/[.+?^${}()|[\]\\]/g, '\\$&').replace(/\*/g, '.*');

/** Matcher of the names of a list, where * stands for anything, ignoring case. */
export function nameMatcher(patterns: string[]): (name: string) => boolean {
  const filled = patterns.map((p) => p.trim()).filter(Boolean);
  if (filled.length === 0) {
    return () => false;
  }
  const pattern = new RegExp(`^(?:${filled.map(patternOf).join('|')})$`, 'i');
  return (name) => pattern.test(name);
}

/** Names that the patterns choose, in the order of the patterns, each once, and the patterns that choose none. */
export function chooseNames(patterns: string[], names: string[]): { chosen: string[]; missing: string[] } {
  const chosen = new Set<string>();
  const missing = patterns.filter((pattern) => {
    const found = names.filter(nameMatcher([pattern]));
    found.forEach((name) => chosen.add(name));
    return found.length === 0;
  });
  return { chosen: [...chosen], missing };
}
