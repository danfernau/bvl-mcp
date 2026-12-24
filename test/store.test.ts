import { mkdtempSync, readdirSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { PsmStore } from '../src/store.ts';
import { FakeApi } from './fake.ts';

let verzeichnis: string;
let offen: PsmStore[];
beforeEach(() => {
  verzeichnis = mkdtempSync(join(tmpdir(), 'psm-'));
  offen = [];
});
afterEach(() => {
  offen.forEach((s) => s.schliesse());
  rmSync(verzeichnis, { recursive: true });
});
function store(api: FakeApi, jetzt?: () => number) {
  const s = new PsmStore({ api, verzeichnis, ...(jetzt && { jetzt }) });
  offen.push(s);
  return s;
}

describe('PsmStore', () => {
  it('lädt gleichzeitig angefragte Daten nur einmal und nutzt den Cache prozessübergreifend', async () => {
    const api = new FakeApi();
    const s = store(api);
    const [a, b] = await Promise.all([s.bestand(), s.bestand()]);
    expect(a).toBe(b);
    expect(api.geladen).toHaveLength(41);
    const zweite = new FakeApi();
    await store(zweite).bestand();
    expect(zweite.geladen).toEqual([]);
  });

  it('wandelt Tagesdaten in deutsche Kalendertage und Leerzeichen in NULL um', async () => {
    const { db } = await store(new FakeApi()).bestand();
    expect(db.prepare("SELECT zul_erstmalig_am a, zul_ende e FROM mittel WHERE kennr = '000001-00'").get()).toEqual({ a: '2014-08-19', e: '2027-12-31' });
    expect(db.prepare('SELECT aufwandbedingung b FROM awg_aufwand').get()).toEqual({ b: null });
  });

  it('übernimmt neuen Datenstand nach Ablauf des Prüfintervalls und entfernt den alten', async () => {
    const api = new FakeApi();
    let t = 0;
    const s = store(api, () => t);
    await s.bestand();
    api.standWert = '2027-01-01T09:00:00Z';
    expect((await s.bestand()).stand).toBe('2026-12-01T09:52:11Z');
    t = 7 * 3_600_000;
    expect((await s.bestand()).stand).toBe('2027-01-01T09:00:00Z');
    expect(readdirSync(verzeichnis)).toEqual(['psm-v1-20270101T090000Z.sqlite']);
  });

  it('arbeitet offline mit lokalen Daten weiter und warnt, bis die API zurück ist', async () => {
    await store(new FakeApi()).bestand();
    const api = new FakeApi();
    api.fehler = new Error('offline');
    let t = 0;
    const s = store(api, () => t);
    const b = await s.bestand();
    expect(b.stand).toBe('2026-12-01T09:52:11Z');
    expect(b.warnung).toContain('offline');
    api.fehler = undefined;
    t = 6 * 60_000;
    expect((await s.bestand()).warnung).toBeUndefined();
  });

  it('meldet Fehler ohne lokale Daten, hinterlässt keine Reste und erholt sich', async () => {
    const api = new FakeApi();
    const original = api.tabelle.bind(api);
    api.tabelle = async (n) => (n === 'kode' ? Promise.reject(new Error('kaputt')) : original(n));
    const s = store(api);
    await expect(s.bestand()).rejects.toThrow('kaputt');
    expect(readdirSync(verzeichnis)).toEqual([]);
    api.tabelle = original;
    expect((await s.bestand()).stand).toBeTruthy();
  });

  it('verwirft Daten, die während einer BVL-Aktualisierung geladen wurden', async () => {
    const api = new FakeApi();
    const original = api.tabelle.bind(api);
    api.tabelle = async (n) => {
      api.standWert = '2027-01-01T09:00:00Z';
      return original(n);
    };
    await expect(store(api).bestand()).rejects.toThrow('während des Ladens');
    expect(readdirSync(verzeichnis)).toEqual([]);
  });

  it('lehnt leere Kerntabellen ab', async () => {
    const api = new FakeApi();
    const original = api.tabelle.bind(api);
    api.tabelle = async (n) => (n === 'mittel' ? [] : original(n));
    await expect(store(api).bestand()).rejects.toThrow('mittel ist leer');
  });
});
