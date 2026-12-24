import type { PsmApi, Zeile } from '../src/api.ts';
import { TABELLEN } from '../src/schema.ts';

export const STAND = '2026-12-01T09:52:11Z';
const ENDE = '2027-12-30T23:00:00Z'; // = 31.12.2027 in Deutschland

const de = (kodeliste: number, kode: string, kodetext: string): Zeile => ({ kodeliste, kode, sprache: 'DE', kodetext, sperre: 'N' });

/** Minimaler Datenbestand: Pflanze > Getreide > Weizen > Winterweizen sowie Hafer; Insekten > Blattläuse > Reblaus. */
export function daten(): Record<string, Zeile[]> {
  const awg = (nr: string, kennr: string, extra: Zeile = {}): Zeile => ({
    awg_id: `${kennr}/00-${nr}`, kennr, antragnr: '00', awgnr: nr, wirkungsbereich: 'I', huk: 'N', genehmigung: 'N', anwenderkategorie: 'Beruflich', ...extra,
  });
  const ziel = (spalte: string) => (awg_id: string, kode: string, ausgenommen = 'N'): Zeile => ({ awg_id, [spalte]: kode, ausgenommen, sortier_nr: 1 });
  const kultur = ziel('kultur');
  const schadorg = ziel('schadorg');
  const A = '000001-00', B = '000002-00', ALT = '000003-00';
  return {
    stand: [{ datum: STAND }],
    mittel: [
      { kennr: A, mittelname: 'Läuse-Stopp', zul_erstmalig_am: '2014-08-18T22:00:00Z', zul_ende: ENDE },
      { kennr: B, mittelname: 'Weizenschutz', zul_erstmalig_am: '2014-08-18T22:00:00Z', zul_ende: ENDE },
      { kennr: ALT, mittelname: 'Gerade Abgelaufen', zul_erstmalig_am: '2014-08-18T22:00:00Z', zul_ende: '2026-12-22T23:00:00Z' },
    ],
    mittel_abgelaufen: [
      { kennr: '000009-00', mittelname: 'Altmittel', zul_erstmalig_am: '2003-03-20T23:00:00Z', zul_ende: '2020-10-30T23:00:00Z', status: 'Zulassungsende durch Zeitablauf', aufbrauchfrist: '2022-04-29T22:00:00Z' },
    ],
    awg: [awg('001', A), awg('002', A, { huk: 'J' }), awg('001', B, { stadium_kultur_von: '12' }), awg('001', ALT), awg('003', A)],
    awg_zulassung: [
      { awg_id: `${A}/00-001`, zul_ende: ENDE }, { awg_id: `${A}/00-002`, zul_ende: ENDE },
      { awg_id: `${A}/00-003`, zul_ende: '2026-11-29T23:00:00Z' }, // endet vor dem Mittel
      { awg_id: `${B}/00-001`, zul_ende: ENDE }, { awg_id: `${ALT}/00-001`, zul_ende: ENDE },
    ],
    awg_kultur: [
      kultur(`${A}/00-001`, 'GETR'), kultur(`${A}/00-001`, 'HAFER', 'J'),
      kultur(`${A}/00-002`, 'HAFER'), kultur(`${A}/00-003`, 'GETR'),
      kultur(`${B}/00-001`, 'WWEIZ'), kultur(`${ALT}/00-001`, 'GETR'),
    ],
    awg_schadorg: [
      schadorg(`${A}/00-001`, 'INSEKT'), schadorg(`${A}/00-001`, 'REBLAUS', 'J'),
      schadorg(`${A}/00-002`, 'LAUS'), schadorg(`${A}/00-003`, 'LAUS'), schadorg(`${B}/00-001`, 'LAUS'), schadorg(`${B}/00-001`, 'KAEFER1'), schadorg(`${A}/00-002`, 'KAEFER2'), schadorg(`${B}/00-001`, 'MEHLT_U'), schadorg(`${ALT}/00-001`, 'LAUS'),
    ],
    kultur_gruppe: [
      { kultur: 'GETR', kultur_gruppe: 'PFL' }, { kultur: 'WEIZ', kultur_gruppe: 'GETR' },
      { kultur: 'WWEIZ', kultur_gruppe: 'WEIZ' }, { kultur: 'HAFER', kultur_gruppe: 'GETR' },
      { kultur: 'PFL', kultur_gruppe: 'GETR' }, // Zyklus darf nicht hängen
    ],
    schadorg_gruppe: [{ schadorg: 'LAUS', schadorg_gruppe: 'INSEKT' }, { schadorg: 'REBLAUS', schadorg_gruppe: 'LAUS' }, { schadorg: 'MEHLT', schadorg_gruppe: 'PILZ' }],
    awg_aufwand: [{ awg_id: `${A}/00-001`, aufwandbedingung: ' ', sortier_nr: 1, m_aufwand: 0.25, m_aufwand_einheit: 'LH', w_aufwand_von: 200, w_aufwand_bis: 400, w_aufwand_einheit: 'LH' }],
    awg_wartezeit: [
      { awg_wartezeit_nr: 1, awg_id: `${A}/00-001`, kultur: 'GETR', anwendungsbereich: null, erlaeuterung: null, sortier_nr: 1, gesetzt_wartezeit: 28, gesetzt_wartezeit_bem: null },
      { awg_wartezeit_nr: 2, awg_id: `${B}/00-001`, kultur: 'WWEIZ', anwendungsbereich: null, erlaeuterung: null, sortier_nr: 1, gesetzt_wartezeit: null, gesetzt_wartezeit_bem: 'XF' },
    ],
    awg_wartezeit_ausg_kultur: [{ awg_wartezeit_nr: 1, kultur: 'HAFER' }],
    awg_zeitpunkt: [
      { awg_id: `${A}/00-001`, zeitpunkt: 'HE', sortier_nr: 2, operand_zu_vorher: 'ODER' },
      { awg_id: `${A}/00-001`, zeitpunkt: 'FR', sortier_nr: 1, operand_zu_vorher: null },
    ],
    auflagen: [
      { auflage: 'NW605', ebene: `${A}/00-001`, anwendbest: 'J', abstand: 5, redu_abstand: '50% 15,90%  5', auflagenr: 1 },
      { auflage: 'SF1', ebene: A, anwendbest: 'N', auflagenr: 2 },
    ],
    wirkstoff: [{ wirknr: '0405', wirkstoffname: 'Glyphosat', wirkstoffname_en: 'glyphosate', kategorie: 'Wirkstoff', genehmigt: 'J' }],
    wirkstoff_gehalt: [
      { kennr: A, wirknr: '0405', wirkvar: 'X31', gehalt_rein: 305.5, gehalt_rein_grundstruktur: 250, gehalt_einheit: 'GL' },
      { kennr: '000009-00', wirknr: '0405', wirkvar: 'X00', gehalt_rein: 0, gehalt_rein_grundstruktur: 100, gehalt_einheit: 'GL' },
    ],
    kode: [
      de(948, 'PFL', 'Pflanzen'), de(948, 'GETR', 'Getreide (Hafer, Weizen)'), de(948, 'WEIZ', 'Weizen'), de(948, 'WWEIZ', 'Winterweizen'), de(948, 'HAFER', 'Hafer'),
      { kodeliste: 948, kode: 'WEIZ', sprache: 'GB', kodetext: 'wheat', sperre: 'N' },
      de(947, 'INSEKT', 'Insekten'), de(947, 'LAUS', 'Blattläuse'), de(947, 'REBLAUS', 'Reblaus'), de(947, 'PILZ', 'Pilze'),
      de(947, 'KAEFER1', 'Kartoffelkäfer'), de(947, 'KAEFER2', 'Kartoffelkäfer'), de(947, 'MEHLT', 'Echter Mehltau'), de(947, 'MEHLT_U', 'Echter Mehltau (Uncinula)'),
      de(21, 'I', 'Insektizid'), de(21, 'H', 'Herbizid'), de(25, 'LH', 'l/ha'), de(25, 'GL', 'g/l'), de(66, 'X31', 'Dimethylamin-Salz'),
      de(30, 'FR', 'Frühjahr'), de(30, 'HE', 'Herbst'), de(74, 'NW605', 'Abstand zu Gewässern'), de(74, 'SF1', 'Handschuhe tragen'),
      de(89, 'XF', 'Langtext Vegetationszeit'),
    ],
    kodeliste: [{ kodeliste: 948, listenname: 'Kulturen' }],
  };
}

export class FakeApi implements PsmApi {
  standWert = STAND;
  fehler: Error | undefined;
  geladen: string[] = [];
  readonly #daten = daten();

  async stand(): Promise<string> {
    if (this.fehler) throw this.fehler;
    return this.standWert;
  }
  async tabelle(name: string): Promise<Zeile[]> {
    if (this.fehler) throw this.fehler;
    this.geladen.push(name);
    const leer = Object.fromEntries(Object.keys(TABELLEN[name]!.spalten).map((s) => [s, null]));
    return (this.#daten[name] ?? []).map((z) => ({ ...leer, ...z }));
  }
}
