// Erzeugt src/schema.ts aus der offiziellen OpenAPI-Beschreibung des BVL.
import { writeFileSync } from 'node:fs';

const SPEC = 'https://psm-api.bvl.bund.de/ords/psm/open-api-catalog/api-v1/';
const TYPEN = { NUMBER: 'zahl', DATE: 'datum', VARCHAR2: 'text', CHAR: 'text' };

const res = await fetch(SPEC);
if (!res.ok) throw new Error(`OpenAPI-Abruf fehlgeschlagen: HTTP ${res.status}`);
const spec = await res.json();

const tabellen = {};
for (const [pfad, { get }] of Object.entries(spec.paths)) {
  const props = get.responses['200'].content['application/json'].schema.properties.items.items.properties;
  const spalten = {};
  for (const [name, { $ref }] of Object.entries(props)) {
    if (name.startsWith('m_row')) continue; // interne Oracle-ROWID
    const typ = TYPEN[$ref?.split('/').pop()];
    if (!typ) throw new Error(`Unbekannter Typ ${$ref} in ${pfad}${name}`);
    spalten[name] = typ;
  }
  const beschreibung = get.description
    .replaceAll('&quot;', '"')
    .replace(/\s+/g, ' ')
    .trim()
    .split(/(?<=\.) /)[0];
  tabellen[pfad.replaceAll('/', '')] = { beschreibung, spalten };
}

writeFileSync(
  new URL('../src/schema.ts', import.meta.url),
  `// GENERIERT von scripts/generate-schema.mjs – nicht von Hand ändern.
export type Spaltentyp = 'text' | 'zahl' | 'datum';
export interface Tabelle {
  beschreibung: string;
  spalten: Record<string, Spaltentyp>;
}

export const TABELLEN: Record<string, Tabelle> = ${JSON.stringify(tabellen, null, 2)};
`,
);
console.log(`${Object.keys(tabellen).length} Tabellen geschrieben`);
