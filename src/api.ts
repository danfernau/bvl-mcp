import { TABELLEN } from './schema.ts';

export const BASIS_URL = 'https://psm-api.bvl.bund.de/ords/psm/api-v1/';
const SEITENGROESSE = 10_000; // Maximum, das die API pro Seite liefert
const VERSUCHE = 3;

export type Zeile = Record<string, string | number | null>;

export interface PsmApi {
  /** Zeitstempel der letzten Datenaktualisierung beim BVL. */
  stand(timeoutMs?: number): Promise<string>;
  tabelle(name: string): Promise<Zeile[]>;
}

interface Seite {
  items: Zeile[];
  hasMore: boolean;
  count: number;
}

const warte = (ms: number) => new Promise((r) => setTimeout(r, ms));

export class BvlApi implements PsmApi {
  readonly #fetch: typeof fetch;
  readonly #pauseMs: number;

  constructor(fetchFn: typeof fetch = fetch, pauseMs = 1_000) {
    this.#fetch = fetchFn;
    this.#pauseMs = pauseMs;
  }

  async stand(timeoutMs = 10_000): Promise<string> {
    const seite = await this.#seite('stand', 0, timeoutMs);
    const datum = seite.items[0]?.datum;
    if (typeof datum !== 'string') throw new Error('BVL-API liefert keinen Datenstand');
    return datum;
  }

  async tabelle(name: string): Promise<Zeile[]> {
    for (let versuch = 1; ; versuch++) {
      const zeilen: Zeile[] = [];
      let seiten = 0;
      for (let mehr = true; mehr; seiten++) {
        const seite = await this.#seite(name, zeilen.length);
        if (seite.hasMore && seite.items.length === 0) {
          throw new Error(`BVL-API: leere Zwischenseite in Tabelle ${name}`);
        }
        for (const z of seite.items) zeilen.push(z);
        mehr = seite.hasMore;
      }
      pruefeSpalten(name, zeilen[0]);
      // Die API sortiert nicht garantiert. Verschiebt sich die Reihenfolge zwischen
      // zwei Seiten, fehlt eine Zeile und eine andere kommt doppelt.
      if (seiten === 1 || new Set(zeilen.map((z) => JSON.stringify(z))).size === zeilen.length) return zeilen;
      if (versuch === VERSUCHE) throw new Error(`BVL-API: inkonsistente Seiten in Tabelle ${name}`);
    }
  }

  async #seite(tabelle: string, offset: number, timeoutMs = 60_000): Promise<Seite> {
    const url = `${BASIS_URL}${tabelle}/?limit=${SEITENGROESSE}&offset=${offset}`;
    for (let versuch = 1; ; versuch++) {
      let fehler: Error;
      try {
        const res = await this.#fetch(url, { signal: AbortSignal.timeout(timeoutMs) });
        if (res.ok) return (await res.json()) as Seite;
        fehler = new Error(`BVL-API: HTTP ${res.status} für ${tabelle}`);
        if (res.status < 500 && res.status !== 429) throw Object.assign(fehler, { endgueltig: true });
      } catch (e) {
        if (e instanceof Error && 'endgueltig' in e) throw e;
        fehler = new Error(`BVL-API nicht erreichbar (${tabelle}): ${e instanceof Error ? e.message : e}`);
      }
      if (versuch >= VERSUCHE) throw fehler;
      await warte(this.#pauseMs * 2 ** (versuch - 1));
    }
  }
}

function pruefeSpalten(name: string, zeile: Zeile | undefined): void {
  if (!zeile) return;
  const fehlend = Object.keys(TABELLEN[name]!.spalten).filter((s) => !(s in zeile));
  if (fehlend.length) {
    throw new Error(`BVL-API-Schema geändert: Tabelle ${name} ohne Spalte(n) ${fehlend.join(', ')}`);
  }
}
