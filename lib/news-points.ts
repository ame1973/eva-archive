/* A translation may repeat the summary or an earlier bullet even when
   the corresponding text is distinct in another language. Keep the
   original keys so server localisation still reads the right entries. */
export function newsPointKeys(
  texts: Record<string, readonly string[]>,
  pick: (values: readonly string[]) => string,
): string[] {
  const seen = new Set([pick(texts.short).trim()]);
  return Object.keys(texts)
    .filter((key) => /^p\d+$/.test(key))
    .sort()
    .filter((key) => {
      const text = pick(texts[key]).trim();
      if (!text || seen.has(text)) return false;
      seen.add(text);
      return true;
    });
}
