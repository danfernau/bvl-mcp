import { existsSync, mkdirSync, readdirSync, renameSync, rmSync, statSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import type { PsmApi, Zeile } from './api.ts';
import { TABELLEN } from './schema.ts';
import { berlinTag, norm } from './text.ts';

/** Hochzählen, sobald sich der Aufbau der lokalen Datenbank ändert. */
const FORMAT = 1;
const DATEI = /^psm-v(\d+)-\d{8}T\d{6}Z\.sqlite$/;
const PARALLEL = 5;
const PRUEFINTERVALL_MS = 6 * 60 * 60 * 1000;
const PRUEFINTERVALL_NACH_FEHLER_MS = 5 * 60 * 1000;
const MUSS_DATEN_HABEN = ['mittel', 'awg', 'awg_kultur', 'awg_schadorg', 'kode', 'wirkstoff', 'auflagen'];

const INDIZES: [tabelle: string, spalten: string][] = [
  ['adresse', 'adresse_nr'],
  ['antrag', 'kennr'],
  ['auflage_redu', 'auflagenr'],
  ['auflagen', 'ebene'],
  ['auflagen', 'auflage'],
  ['awg', 'awg_id'],
  ['awg', 'kennr'],
  ['awg_aufwand', 'awg_id'],
  ['awg_bem', 'awg_id'],
  ['awg_kultur', 'awg_id'],
  ['awg_kultur', 'kultur'],
  ['awg_partner', 'awg_id'],
  ['awg_partner_aufwand', 'awg_id'],
  ['awg_schadorg', 'awg_id'],
  ['awg_schadorg', 'schadorg'],
  ['awg_verwendungszweck', 'awg_id'],
  ['awg_wartezeit', 'awg_id'],
  ['awg_wartezeit_ausg_kultur', 'awg_wartezeit_nr'],
  ['awg_zeitpunkt', 'awg_id'],
  ['awg_zulassung', 'awg_id'],
  ['ghs_gefahrenhinweise', 'kennr'],
  ['ghs_gefahrensymbole', 'kennr'],
  ['ghs_sicherheitshinweise', 'kennr'],
  ['ghs_signalwoerter', 'kennr'],
  ['hinweis', 'ebene'],
  ['kode', 'kodeliste, kode'],
  ['mittel', 'kennr'],
  ['mittel_abgelaufen', 'kennr'],
  ['mittel_abpackung', 'kennr'],
  ['mittel_vertrieb', 'kennr'],
  ['mittel_wirkbereich', 'kennr'],
  ['parallelimport_gueltig', 'pi_referenz_kennr'],
  ['wirkstoff_gehalt', 'kennr'],
  ['wirkstoff_gehalt', 'wirknr'],
];

export interface Datenbestand {
  db: DatabaseSync;
  /** Aktualisierungszeitpunkt beim BVL (ISO, UTC). */
  stand: string;
  /** Gesetzt, wenn die Aktualität gerade nicht geprüft werden konnte. */
  warnung?: string;
}

export interface StoreOptionen {
  api: PsmApi;
  verzeichnis?: string;
  jetzt?: () => number;
}

/**
 * Lokaler SQLite-Spiegel der PSM-Daten. Pro BVL-Datenstand gibt es genau eine
 * unveränderliche Datei, daher können sich mehrere Serverprozesse einen Cache teilen.
 */
export class PsmStore {
  readonly #api: PsmApi;
  readonly #verzeichnis: string;
  readonly #jetzt: () => number;
  #bestand: Datenbestand | undefined;
  #naechstePruefung = 0;
  #laufend: Promise<Datenbestand> | undefined;

  constructor({ api, verzeichnis, jetzt }: StoreOptionen) {
    this.#api = api;
    this.#verzeichnis =
      verzeichnis ?? process.env.BVL_CACHE_DIR ?? join(process.env.XDG_CACHE_HOME ?? join(homedir(), '.cache'), 'bvl-psm-mcp');
    this.#jetzt = jetzt ?? Date.now;
  }

  async bestand(): Promise<Datenbestand> {
    if (this.#bestand && this.#jetzt() < this.#naechstePruefung) return this.#bestand;
    this.#laufend ??= this.#aktualisiere().finally(() => (this.#laufend = undefined));
    return this.#laufend;
  }

  schliesse(): void {
    this.#bestand?.db.close();
    this.#bestand = undefined;
  }

  async #aktualisiere(): Promise<Datenbestand> {
    mkdirSync(this.#verzeichnis, { recursive: true });
    try {
      const stand = await this.#api.stand();
      const datei = this.#pfad(stand);
      if (!existsSync(datei)) await this.#baue(stand, datei);
      this.#wechsle(datei, stand);
      this.#raeumeAuf(datei);
      this.#naechstePruefung = this.#jetzt() + PRUEFINTERVALL_MS;
    } catch (e) {
      const grund = e instanceof Error ? e.message : String(e);
      const lokal = this.#bestand ? undefined : this.#neuesteLokale();
      if (lokal) this.#wechsle(lokal.datei, lokal.stand);
      if (!this.#bestand) throw new Error(`Keine PSM-Daten verfügbar. ${grund}`);
      this.#bestand.warnung = `Aktualität nicht prüfbar, lokaler Datenbestand wird verwendet. ${grund}`;
      this.#naechstePruefung = this.#jetzt() + PRUEFINTERVALL_NACH_FEHLER_MS;
    }
    return this.#bestand!;
  }

  #pfad(stand: string): string {
    const kompakt = new Date(stand).toISOString().replace(/\.\d+Z$/, 'Z').replace(/[-:]/g, '');
    return join(this.#verzeichnis, `psm-v${FORMAT}-${kompakt}.sqlite`);
  }

  #wechsle(datei: string, stand: string): void {
    if (this.#bestand?.stand === stand) {
      delete this.#bestand.warnung;
      return;
    }
    const db = oeffne(datei);
    // Gefahrlos: Aufrufer fragen nach `await bestand()` synchron ab und halten den Handle nicht.
    this.#bestand?.db.close();
    this.#bestand = { db, stand };
  }

  #neuesteLokale(): { datei: string; stand: string } | undefined {
    const name = readdirSync(this.#verzeichnis)
      .filter((n) => n.startsWith(`psm-v${FORMAT}-`) && DATEI.test(n))
      .sort()
      .at(-1);
    if (!name) return undefined;
    const t = name.slice(name.lastIndexOf('-') + 1);
    const stand = t.replace(/^(\d{4})(\d\d)(\d\d)T(\d\d)(\d\d)(\d\d)Z.*$/, '$1-$2-$3T$4:$5:$6Z');
    return { datei: join(this.#verzeichnis, name), stand };
  }

  async #baue(stand: string, ziel: string): Promise<void> {
    const tmp = `${ziel}.${process.pid}.tmp`;
    rmSync(tmp, { force: true });
    const db = new DatabaseSync(tmp);
    try {
      db.exec('PRAGMA journal_mode = OFF; PRAGMA synchronous = OFF');
      // Größte Tabellen zuerst, damit am Ende keine allein nachläuft.
      const zuerst = ['auflagen', 'awg', 'awg_wartezeit', 'awg_aufwand', 'awg_schadorg', 'awg_kultur', 'awg_zeitpunkt'];
      const offen = [...zuerst, ...Object.keys(TABELLEN).filter((t) => !zuerst.includes(t))];
      await Promise.all(
        Array.from({ length: PARALLEL }, async () => {
          for (let name = offen.shift(); name; name = offen.shift()) {
            try {
              schreibeTabelle(db, name, await this.#api.tabelle(name));
            } catch (e) {
              offen.length = 0; // übrige Worker nicht weiterladen lassen
              throw e;
            }
          }
        }),
      );
      if ((await this.#api.stand()) !== stand) throw new Error('BVL hat die Daten während des Ladens aktualisiert.');
      ergaenze(db);
      db.close();
      renameSync(tmp, ziel);
    } catch (e) {
      if (db.isOpen) db.close();
      rmSync(tmp, { force: true });
      // Ein parallel gestarteter Prozess kann dieselbe Datei bereits fertiggestellt haben.
      if (!existsSync(ziel)) throw e;
    }
  }

  #raeumeAuf(aktuell: string): void {
    for (const name of readdirSync(this.#verzeichnis)) {
      const pfad = join(this.#verzeichnis, name);
      if (pfad === aktuell) continue;
      try {
        const verwaist = /^psm-v\d+-.*\.tmp$/.test(name) && this.#jetzt() - statSync(pfad).mtimeMs > 3_600_000;
        const format = Number(DATEI.exec(name)?.[1] ?? Infinity);
        if (verwaist || format <= FORMAT) rmSync(pfad);
      } catch {
        // Unter Windows evtl. noch von einem anderen Prozess geöffnet – beim nächsten Mal.
      }
    }
  }
}

function oeffne(datei: string): DatabaseSync {
  const db = new DatabaseSync(datei, { readOnly: true });
  db.function('norm', { deterministic: true }, (w) => (w === null ? null : norm(String(w))));
  return db;
}

function schreibeTabelle(db: DatabaseSync, name: string, zeilen: Zeile[]): void {
  if (zeilen.length === 0 && MUSS_DATEN_HABEN.includes(name)) throw new Error(`BVL-API: Tabelle ${name} ist leer`);
  const spalten = Object.entries(TABELLEN[name]!.spalten);
  db.exec(`CREATE TABLE ${name} (${spalten.map(([s, t]) => `${s} ${t === 'zahl' ? 'NUMERIC' : 'TEXT'}`).join(', ')})`);
  const einfuegen = db.prepare(`INSERT INTO ${name} VALUES (${spalten.map(() => '?').join(', ')})`);
  const tage = new Map<string, string>();
  db.exec('BEGIN');
  for (const z of zeilen) {
    einfuegen.run(
      ...spalten.map(([s, typ]) => {
        const w = z[s];
        if (typeof w !== 'string') return w ?? null;
        if (typ === 'datum' && name !== 'stand') {
          let tag = tage.get(w);
          if (!tag) tage.set(w, (tag = berlinTag(w)));
          return tag;
        }
        return w.trim() || null; // API füllt feste Feldbreiten mit Leerzeichen auf
      }),
    );
  }
  db.exec('COMMIT');
}

/** Indizes, deutsche Kodetexte und die transitive Hülle der beiden Gruppenbäume. */
function ergaenze(db: DatabaseSync): void {
  INDIZES.forEach(([t, s], i) => db.exec(`CREATE INDEX i${i}_${t} ON ${t} (${s})`));
  db.exec(`
    CREATE TABLE kodetext (kodeliste INT, kode TEXT COLLATE NOCASE, text TEXT, gesperrt TEXT, PRIMARY KEY (kodeliste, kode)) WITHOUT ROWID;
    INSERT OR IGNORE INTO kodetext
      SELECT kodeliste, kode, kodetext, sperre FROM kode WHERE kodetext IS NOT NULL
      ORDER BY CASE sprache WHEN 'DE' THEN 0 WHEN 'GB' THEN 1 WHEN 'VA' THEN 2 ELSE 3 END, sperre = 'J';
  `);
  for (const [art, liste] of [['kultur', 948], ['schadorg', 947]] as const) {
    db.exec(`
      CREATE TABLE ${art}_huelle (kode TEXT, vorfahr TEXT, PRIMARY KEY (kode, vorfahr)) WITHOUT ROWID;
      INSERT INTO ${art}_huelle
        WITH RECURSIVE
          alle(kode) AS (
            SELECT ${art} FROM ${art}_gruppe UNION SELECT ${art}_gruppe FROM ${art}_gruppe
            UNION SELECT ${art} FROM awg_${art}
          ),
          h(kode, vorfahr) AS (
            SELECT kode, kode FROM alle
            UNION SELECT h.kode, g.${art}_gruppe FROM h JOIN ${art}_gruppe g ON g.${art} = h.vorfahr
          )
        SELECT kode, vorfahr FROM h;
      CREATE INDEX i_${art}_huelle ON ${art}_huelle (vorfahr);
      CREATE VIEW ${art}_name AS SELECT kode, text, gesperrt FROM kodetext WHERE kodeliste = ${liste};
    `);
  }
  db.exec('ANALYZE');
}
