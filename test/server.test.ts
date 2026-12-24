import { Client, StreamableHTTPClientTransport } from '@modelcontextprotocol/client';
import { createMcpHandler } from '@modelcontextprotocol/server';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { erstelleServer } from '../src/server.ts';
import { PsmStore } from '../src/store.ts';
import { FakeApi } from './fake.ts';

const verzeichnis = mkdtempSync(join(tmpdir(), 'psm-'));
const store = new PsmStore({ api: new FakeApi(), verzeichnis });
// 23:30 UTC am 23.12. ist in Deutschland bereits der 24.12.
const handler = createMcpHandler(() => erstelleServer(store, () => new Date('2026-12-23T23:30:00Z')));
const client = new Client({ name: 'test', version: '1.0.0' }, { versionNegotiation: { mode: 'auto' } });

beforeAll(() =>
  client.connect(new StreamableHTTPClientTransport(new URL('http://test.local/mcp'), { fetch: (u, i) => handler.fetch(new Request(u, i)) })),
);
afterAll(async () => {
  await client.close();
  await handler.close();
  store.schliesse();
  rmSync(verzeichnis, { recursive: true });
});

async function roh(name: string, args: Record<string, unknown> = {}) {
  const r = await client.callTool({ name, arguments: args });
  return { fehler: r.isError === true, text: (r.content[0] as { text: string }).text };
}
async function ruf(name: string, args?: Record<string, unknown>) {
  const { fehler, text } = await roh(name, args);
  if (fehler) throw new Error(text);
  return JSON.parse(text);
}
const ids = (r: { anwendungen?: { awg_id: string }[] }) => (r.anwendungen ?? []).map((a) => a.awg_id);

describe('search_anwendungen', () => {
  it('findet Gruppenzulassungen und zählt keine abgelaufenen', async () => {
    const r = await ruf('search_anwendungen', { kultur: 'Winterweizen', schadorganismus: 'blattlaeuse' });
    expect(ids(r)).toEqual(['000001-00/00-001', '000002-00/00-001']);
  });
  it('respektiert ausgenommene Kulturen und Schadorganismen', async () => {
    expect(ids(await ruf('search_anwendungen', { kultur: 'Hafer' }))).toEqual(['000001-00/00-002']);
    expect(ids(await ruf('search_anwendungen', { kultur: 'Winterweizen', schadorganismus: 'Reblaus' }))).toEqual(['000002-00/00-001']);
  });
  it('trennt vollständige Treffer von Teilgruppen', async () => {
    const r = await ruf('search_anwendungen', { kultur: 'Getreide' });
    expect(ids(r)).toEqual(['000001-00/00-001']);
    expect(r.gesucht.kultur).toContain('GETR');
    expect(r.weitere_nur_fuer_teilgruppen).toBe(2);
    expect(ids(await ruf('search_anwendungen', { kultur: 'Getreide', nur_teilgruppen: true }))).toEqual(['000001-00/00-002', '000002-00/00-001']);
  });
  it('löst Aufwand und Wartezeit lesbar auf', async () => {
    const [a, b] = (await ruf('search_anwendungen', { kultur: 'wheat' })).anwendungen;
    expect(b).toBeUndefined();
    expect(a.aufwand).toEqual(['0,25 l/ha in 200 bis 400 l/ha Wasser']);
    expect(a.wartezeit).toEqual(['Getreide (Hafer, Weizen), ausgenommen Hafer: 28 Tage']);
    expect(a.kulturen_ausgenommen).toEqual(['Hafer']);
  });
  it('durchsucht doppelt vergebene Kodes gleichen Namens gemeinsam', async () => {
    const r = await ruf('search_anwendungen', { schadorganismus: 'Kartoffelkäfer' });
    expect(r.gesucht.schadorganismus).toBe('Kartoffelkäfer (KAEFER1, KAEFER2)');
    expect(ids(r)).toEqual(['000001-00/00-002', '000002-00/00-001']);
  });
  it('fragt bei ungenutztem Oberbegriff nach statt null Treffer zu melden', async () => {
    const r = await roh('search_anwendungen', { schadorganismus: 'Echter Mehltau' });
    expect(r.fehler).toBe(true);
    expect(r.text).toContain('MEHLT_U = Echter Mehltau (Uncinula) [1 Anwendungen]');
    expect(ids(await ruf('search_anwendungen', { schadorganismus: 'MEHLT_U' }))).toEqual(['000002-00/00-001']);
  });
  it('blättert', async () => {
    const r = await ruf('search_anwendungen', { kultur: 'Winterweizen', limit: 1 });
    expect(r).toMatchObject({ treffer_gesamt: 2, geliefert: 1, naechster_offset: 1 });
    expect((await ruf('search_anwendungen', { kultur: 'Winterweizen', limit: 1, offset: 1 })).naechster_offset).toBeUndefined();
  });
  it.each([
    [{ kultur: 'eiz' }, 'WEIZ = Weizen'],
    [{ kultur: 'Quatsch' }, 'nicht gefunden'],
    [{}, 'mindestens'],
    [{ mittel: 'Altmittel' }, 'nicht mehr zugelassen'],
    [{ kultur: 'Hafer', wirkungsbereich: 'Zauberei' }, 'Insektizid'],
  ])('gibt bei %j einen hilfreichen Fehler', async (args, erwartet) => {
    const r = await roh('search_anwendungen', args);
    expect(r.fehler).toBe(true);
    expect(r.text).toContain(erwartet);
  });
});

describe('search_mittel / get_mittel', () => {
  it('sucht umlauttolerant und blendet abgelaufene aus', async () => {
    expect((await ruf('search_mittel', { name: 'laeuse stopp' })).mittel[0]).toMatchObject({
      kennr: '000001-00', zugelassen: true, wirkstoffe: ['Glyphosat 250 g/l (als Dimethylamin-Salz: 305,5 g/l)'],
    });
    expect((await ruf('search_mittel', {})).treffer_gesamt).toBe(2);
    expect((await ruf('search_mittel', { status: 'abgelaufen' })).treffer_gesamt).toBe(2);
    expect((await ruf('search_mittel', { status: 'alle', wirkstoff: 'glyphosate' })).treffer_gesamt).toBe(2);
  });
  it('filtert über Anwendungen und nennt Mittel für Teilgruppen', async () => {
    const r = await ruf('search_mittel', { kultur: 'Getreide', schadorganismus: 'Blattläuse' });
    expect(r.mittel.map((m: { kennr: string }) => m.kennr)).toEqual(['000001-00']);
    expect(r.weitere_mittel_nur_fuer_teilgruppen).toBe(1);
    expect((await ruf('search_mittel', { nur_haus_und_kleingarten: true })).treffer_gesamt).toBe(1);
  });
  it('markiert überschrittenes Zulassungsende und Aufbrauchfrist', async () => {
    expect(await ruf('get_mittel', { mittel: '3-00'.padStart(9, '0') })).toMatchObject({ zugelassen: false, status: 'Zulassungsende überschritten' });
    expect(await ruf('get_mittel', { mittel: 'altmittel' })).toMatchObject({ zugelassen: false, aufbrauchfrist: '2022-04-30', aufbrauchfrist_abgelaufen: true });
  });
});

describe('get_anwendung', () => {
  it('liefert Auflagen von Anwendung und Mittel sowie den Zeitpunkt in richtiger Reihenfolge', async () => {
    const a = await ruf('get_anwendung', { awg_id: '000001-00/00-001' });
    expect(a.zeitpunkt).toBe('Frühjahr oder Herbst');
    expect(a.auflagen_dieser_anwendung.anwendungsbestimmungen_bussgeldbewehrt[0]).toMatchObject({ kode: 'NW605', abstand: '5 m', reduzierte_abstaende: '50% 15,90%  5' });
    expect(a.auflagen_des_mittels.sonstige_auflagen[0].text).toBe('Handschuhe tragen');
  });
});

describe('Rohdaten und Rahmen', () => {
  it('prüft Spaltennamen gegen das Schema', async () => {
    expect((await ruf('query_tabelle', { tabelle: 'awg', gleich: { kennr: '000001-00' }, spalten: ['awg_id'] })).treffer_gesamt).toBe(3);
    for (const boese of ['kennr = kennr --', 'constructor', 'rowid']) {
      expect((await roh('query_tabelle', { tabelle: 'awg', gleich: { [boese]: 'x' } })).text).toContain('keine Spalte');
    }
  });
  it('nennt Quelle und Stand in jeder Antwort', async () => {
    const r = await ruf('get_datenstand');
    expect(r.quelle).toContain('Stand 2026-12-01');
    expect(r.tabellen).toHaveLength(41);
  });
  it('kennzeichnet alle Tools als nur lesend', async () => {
    const { tools } = await client.listTools();
    expect(tools).toHaveLength(10);
    expect(tools.every((t) => t.annotations?.readOnlyHint && t.description)).toBe(true);
  });
});
