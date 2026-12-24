import { McpServer } from '@modelcontextprotocol/server';
import * as z from 'zod/v4';
import { Abfragen, type Seite } from './abfragen.ts';
import { TABELLEN } from './schema.ts';
import type { PsmStore } from './store.ts';
import { berlinTag, kompakt } from './text.ts';

const ANLEITUNG = `Amtliche Zulassungsdaten für Pflanzenschutzmittel (PSM) in Deutschland, Quelle: PSM-API des BVL, monatlich aktualisiert.

Typischer Ablauf: search_mittel oder search_anwendungen (z. B. Kultur + Schadorganismus) → get_anwendung für Auflagen, Aufwand und Wartezeit einer konkreten Anwendung → get_mittel für Mittel-Stammdaten.

Wichtig:
- Zugelassen ist immer nur die konkrete Anwendung (Mittel + Kultur + Schadorganismus), nicht das Mittel allgemein.
- Kulturen/Schadorganismen sind hierarchisch. Die Suche berücksichtigt übergeordnete Gruppen und Ausnahmen automatisch.
- "weitere_nur_fuer_teilgruppen" sind Anwendungen, die nur einen Teil des Gesuchten abdecken; mit nur_teilgruppen=true abrufbar.
- Bei Empfehlungen Auflagen, Wartezeit und Zulassungsende nennen und darauf hinweisen, dass Gebrauchsanleitung und aktuelle BVL-Bekanntmachungen maßgeblich sind. Notfallzulassungen und kurzfristige Widerrufe können in den Monatsdaten fehlen.
- Das Feld "quelle" ist bei Weiterveröffentlichung der Daten anzugeben (Nutzungsbedingungen des BVL).`;

const NUR_LESEN = { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false } as const;

const seite = (max: number, standard: number) => ({
  limit: z.number().int().min(1).max(max).default(standard).describe(`Treffer pro Seite (max. ${max})`),
  offset: z.number().int().min(0).default(0).describe('Für Folgeseiten: naechster_offset der vorigen Antwort'),
});

const text = z.string().trim().min(1).max(200);
const filter = {
  wirkstoff: text.optional().describe('Wirkstoffname oder Teil davon (deutsch/englisch), z. B. "Glyphosat", oder 4-stellige Wirkstoffnummer'),
  kultur: text.optional().describe('Kultur als Name oder BVL-/EPPO-Kode, z. B. "Winterweichweizen", "Apfel", "TRZAW"'),
  schadorganismus: text.optional().describe('Schadorganismus/Zweck als Name oder Kode, z. B. "Blattläuse", "Echter Mehltau", "APXXSP"'),
  wirkungsbereich: text.optional().describe('z. B. Herbizid, Fungizid, Insektizid, Akarizid, Molluskizid, Wachstumsregler'),
  nur_haus_und_kleingarten: z.boolean().optional().describe('Nur Anwendungen, die im Haus- und Kleingarten zulässig sind'),
};

export function erstelleServer(store: PsmStore, jetzt: () => Date = () => new Date()): McpServer {
  const server = new McpServer({ name: 'bvl-psm', version: '0.1.1' }, { instructions: ANLEITUNG });

  /** Führt eine Abfrage aus und ergänzt Quelle, Datenstand und ggf. Aktualitätswarnung. */
  async function antworte(abfrage: (a: Abfragen) => object) {
    const { db, stand, warnung } = await store.bestand();
    const ergebnis = abfrage(new Abfragen(db, berlinTag(jetzt())));
    const tag = berlinTag(stand);
    const quelle = `BUNDESAMT FÜR VERBRAUCHERSCHUTZ UND LEBENSMITTELSICHERHEIT (BVL) ${tag.slice(0, 4)}: https://psm-api.bvl.bund.de/, Stand ${tag}`;
    return { content: [{ type: 'text' as const, text: JSON.stringify(kompakt({ ...ergebnis, warnung, quelle })) }] };
  }

  server.registerTool(
    'search_mittel',
    {
      title: 'Pflanzenschutzmittel suchen',
      description:
        'Sucht Pflanzenschutzmittel nach Handelsname/Kennnummer, Wirkstoff, Kultur, Schadorganismus oder Wirkungsbereich. Liefert je Mittel Zulassungsstatus und Wirkstoffe. Alle Filter werden UND-verknüpft; Kultur und Schadorganismus müssen in derselben Anwendung zugelassen sein.',
      inputSchema: z.object({
        name: text.optional().describe('Handelsname (Teil genügt) oder Kennnummer, z. B. "Roundup" oder "024345-72"'),
        ...filter,
        status: z.enum(['zugelassen', 'abgelaufen', 'alle']).default('zugelassen').describe('Abgelaufene Mittel ab dem Jahr 2000, inkl. ruhender Zulassungen'),
        ...seite(100, 25),
      }),
      annotations: NUR_LESEN,
    },
    ({ limit, offset, ...f }) => antworte((a) => a.sucheMittel(f, { limit, offset })),
  );

  server.registerTool(
    'get_mittel',
    {
      title: 'Mittel-Details',
      description:
        'Stammdaten eines Mittels: Status, Zulassungsende, Aufbrauchfrist, Wirkstoffgehalte, Zulassungsinhaber, GHS-Kennzeichnung, für das ganze Mittel geltende Auflagen und Hinweise, Packungen. Anwendungen separat über search_anwendungen.',
      inputSchema: z.object({ mittel: text.describe('Kennnummer (z. B. "024345-72") oder exakter Handelsname') }),
      annotations: NUR_LESEN,
    },
    ({ mittel }) => antworte((a) => a.mittel(mittel)),
  );

  server.registerTool(
    'search_anwendungen',
    {
      title: 'Zugelassene Anwendungen suchen',
      description:
        'Beantwortet "Was darf ich in Kultur X gegen Y einsetzen?" und "Wofür ist Mittel Z zugelassen?". Liefert aktuell zugelassene Anwendungen (Indikationen) mit Aufwand, Wartezeit, BBCH-Stadium und Anwenderkategorie. Mindestens mittel, wirkstoff, kultur oder schadorganismus angeben.',
      inputSchema: z.object({
        mittel: text.optional().describe('Kennnummer oder exakter Handelsname'),
        ...filter,
        nur_teilgruppen: z
          .boolean()
          .default(false)
          .describe('Statt vollständiger Treffer nur solche, die bloß Teile der gesuchten Gruppe abdecken (Suche "Getreide" → Anwendung nur in Gerste)'),
        ...seite(50, 20),
      }),
      annotations: NUR_LESEN,
    },
    ({ limit, offset, nur_teilgruppen, ...f }) =>
      antworte((a) => a.sucheAnwendungen({ ...f, teilgruppen: nur_teilgruppen }, { limit, offset })),
  );

  server.registerTool(
    'get_anwendung',
    {
      title: 'Anwendungs-Details',
      description:
        'Alle Details einer zugelassenen Anwendung: Aufwandmengen, Zeitpunkt, Stadien, Anzahl, Wartezeiten, Tankmischpartner sowie Auflagen im Volltext – sowohl der Anwendung als auch des ganzen Mittels (beide gelten), inkl. bußgeldbewehrter Anwendungsbestimmungen und Gewässerabständen.',
      inputSchema: z.object({ awg_id: text.describe('Aus search_anwendungen, z. B. "007472-60/01-012"') }),
      annotations: NUR_LESEN,
    },
    ({ awg_id }) => antworte((a) => a.anwendung(awg_id)),
  );

  server.registerTool(
    'search_wirkstoffe',
    {
      title: 'Wirkstoffe suchen',
      description: 'Sucht Wirkstoffe, Safener und Synergisten mit EU-Genehmigungsstatus und Anzahl aktuell zugelassener Mittel.',
      inputSchema: z.object({ name: text.describe('Name (Teil genügt, deutsch/englisch) oder 4-stellige Wirkstoffnummer'), ...seite(100, 25) }),
      annotations: NUR_LESEN,
    },
    ({ name, limit, offset }) => antworte((a) => a.sucheWirkstoffe(name, { limit, offset })),
  );

  server.registerTool(
    'search_parallelimporte',
    {
      title: 'Parallelimporte suchen',
      description: 'Sucht Parallelimport-Mittel zu in Deutschland zugelassenen Referenzmitteln.',
      inputSchema: z.object({
        suche: text.optional().describe('Name des Import- oder Referenzmittels oder Kennnummer des Referenzmittels'),
        importeur: text.optional(),
        status: z.enum(['gueltig', 'abgelaufen']).default('gueltig'),
        ...seite(100, 25),
      }),
      annotations: NUR_LESEN,
    },
    ({ limit, offset, ...f }) => antworte((a) => a.sucheParallelimporte(f, { limit, offset })),
  );

  server.registerTool(
    'search_zusatz_und_staerkungsmittel',
    {
      title: 'Zusatzstoffe und Pflanzenstärkungsmittel suchen',
      description: 'Sucht genehmigte Zusatzstoffe oder angemeldete Pflanzenstärkungsmittel. Diese sind keine Pflanzenschutzmittel und fehlen daher in search_mittel.',
      inputSchema: z.object({
        art: z.enum(['zusatzstoff', 'staerkungsmittel']),
        name: text.optional().describe('Handelsname (Teil genügt) oder Kennnummer; ohne Angabe werden alle gelistet'),
        ...seite(100, 25),
      }),
      annotations: NUR_LESEN,
    },
    ({ limit, offset, ...f }) => antworte((a) => a.sucheZusatzUndStaerkungsmittel(f, { limit, offset })),
  );

  server.registerTool(
    'search_kodes',
    {
      title: 'Kodes nachschlagen',
      description:
        'Schlägt BVL-Kodes in beide Richtungen nach: Kulturen und Schadorganismen (mit über-/untergeordneten Gruppen, auch englische/lateinische Namen) oder Auflagen wie "NW605". Hilft, wenn eine Kultur oder ein Schadorganismus nicht eindeutig ist.',
      inputSchema: z.object({
        art: z.union([z.enum(['kultur', 'schadorganismus', 'auflage']), z.number().int()]).describe('Oder Nummer einer anderen BVL-Kodeliste'),
        suche: text.describe('Kode oder Teil des Textes'),
        ...seite(100, 20),
      }),
      annotations: NUR_LESEN,
    },
    ({ limit, offset, ...f }) => antworte((a) => a.sucheKodes(f, { limit, offset })),
  );

  server.registerTool(
    'query_tabelle',
    {
      title: 'Rohdaten einer BVL-Tabelle',
      description:
        'Fallback: direkter, unkodierter Zugriff auf jede Tabelle der PSM-API, wenn die anderen Tools nicht reichen. Tabellen und Spalten über get_datenstand. Datumswerte als YYYY-MM-DD (deutsche Zeit).',
      inputSchema: z.object({
        tabelle: z.enum(Object.keys(TABELLEN) as [string, ...string[]]),
        gleich: z.record(z.string(), z.union([z.string(), z.number(), z.null()])).optional().describe('Spalte → exakter Wert, z. B. {"kennr": "024345-72"}'),
        enthaelt: z.record(z.string(), z.string()).optional().describe('Spalte → Teiltext (Groß-/Kleinschreibung egal)'),
        spalten: z.array(z.string()).optional().describe('Nur diese Spalten liefern'),
        ...seite(200, 50),
      }),
      annotations: NUR_LESEN,
    },
    ({ limit, offset, ...f }) => antworte((a) => a.tabelle(f, { limit, offset } satisfies Seite)),
  );

  server.registerTool(
    'get_datenstand',
    {
      title: 'Datenstand und Tabellenübersicht',
      description: 'Zeigt, von wann die BVL-Daten sind, sowie alle Tabellen mit Beschreibung, Spalten und Zeilenzahl.',
      inputSchema: z.object({}),
      annotations: NUR_LESEN,
    },
    () =>
      antworte((a) => ({
        tabellen: Object.entries(TABELLEN).map(([name, t]) => ({
          name,
          beschreibung: t.beschreibung,
          spalten: Object.keys(t.spalten).join(', '),
          zeilen: a.zeilenzahl(name),
        })),
      })),
  );

  return server;
}
