/** Vergleichsform für Suchen: klein, Umlaute ausgeschrieben, ohne Akzente. */
export function norm(wert: string): string {
  return wert
    .toLowerCase()
    .normalize('NFC')
    .replaceAll('ä', 'ae')
    .replaceAll('ö', 'oe')
    .replaceAll('ü', 'ue')
    .replaceAll('ß', 'ss')
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .replace(/\s+/g, ' ')
    .trim();
}

const berlin = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/Berlin' });

/**
 * Kalendertag in Deutschland als YYYY-MM-DD. Die API liefert Tagesdaten als
 * Mitternacht Berliner Zeit in UTC – einfaches Abschneiden läge einen Tag daneben.
 */
export function berlinTag(zeitpunkt: string | Date): string {
  return berlin.format(new Date(zeitpunkt));
}

/** Von/bis-Felder gemäß BVL-Erläuterungen (Tab. 1–3) in Text auflösen. */
export function bereich(
  von: string | number | null,
  bis: string | number | null,
  worte: { nurVon: string; nurBis: string },
): string | null {
  if (von === null && bis === null) return null;
  if (bis === null) return `${worte.nurVon} ${von}`;
  if (von === null) return `${worte.nurBis} ${bis}`;
  return von === bis ? `${von}` : `${von} bis ${bis}`;
}

/** Entfernt null, leere Strings, leere Arrays und leere Objekte rekursiv. */
export function kompakt(wert: unknown): unknown {
  if (Array.isArray(wert)) return wert.map(kompakt).filter((w) => w !== undefined);
  if (wert !== null && typeof wert === 'object') {
    const eintraege = Object.entries(wert)
      .map(([k, w]) => [k, kompakt(w)] as const)
      .filter(([, w]) => w !== undefined && !(Array.isArray(w) && w.length === 0));
    return eintraege.length ? Object.fromEntries(eintraege) : undefined;
  }
  return wert === null || wert === '' ? undefined : wert;
}
