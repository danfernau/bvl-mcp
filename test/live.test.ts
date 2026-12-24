// Prüft die echten BVL-Daten. Nur mit BVL_LIVE=1 (pnpm test:live); lädt beim ersten Mal ca. 15 s.
import { describe, expect, it } from 'vitest';
import { Abfragen } from '../src/abfragen.ts';
import { BvlApi } from '../src/api.ts';
import { PsmStore } from '../src/store.ts';
import { berlinTag } from '../src/text.ts';

describe.runIf(process.env.BVL_LIVE)('BVL live', () => {
  it('deckt die Datenannahmen des Servers ab', { timeout: 120_000 }, async () => {
    const store = new PsmStore({ api: new BvlApi() });
    const { db, warnung } = await store.bestand();
    const n = (sql: string) => Number(db.prepare(`SELECT count(*) AS n FROM ${sql}`).get()!.n);
    expect(warnung).toBeUndefined();
    expect(n('mittel')).toBeGreaterThan(1000);
    // Jede Anwendung hat genau ein Mittel und ein Zulassungsende, jede Auflage ein Ziel.
    expect(n('awg WHERE kennr NOT IN (SELECT kennr FROM mittel)')).toBe(0);
    expect(n('awg_zulassung')).toBe(n('awg'));
    expect(n('auflagen WHERE ebene NOT IN (SELECT awg_id FROM awg) AND ebene NOT IN (SELECT kennr FROM mittel)')).toBe(0);
    expect(n("awg_kultur WHERE kultur NOT IN (SELECT kode FROM kultur_name)")).toBe(0);
    expect(n("awg_schadorg WHERE schadorg NOT IN (SELECT kode FROM schadorg_name)")).toBe(0);

    const a = new Abfragen(db, berlinTag(new Date()));
    const r = a.sucheAnwendungen({ kultur: 'Winterweichweizen', schadorganismus: 'Blattläuse' }, { limit: 5, offset: 0 });
    expect(r.treffer_gesamt).toBeGreaterThan(10);
    store.schliesse();
  });
});
