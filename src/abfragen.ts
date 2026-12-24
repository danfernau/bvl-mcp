import type { DatabaseSync, SQLInputValue } from 'node:sqlite';
import { TABELLEN } from './schema.ts';
import { bereich, norm } from './text.ts';

type Wert = string | number | null;
type Baum = 'kultur' | 'schadorg';

/** Fehler, den das Modell durch eine geänderte Eingabe selbst beheben kann. */
export class EingabeFehler extends Error {}

export const WARTEZEIT_KURZ: Record<string, string> = {
  XF: 'F (durch Anwendungsbedingungen/Vegetationszeit abgedeckt)',
  XN: 'N (ohne Bedeutung)',
};

/** Sammelt WHERE-Bedingungen samt Parametern in passender Reihenfolge. */
class Bedingungen {
  readonly #sql: string[] = [];
  readonly werte: SQLInputValue[] = [];
  und(sql: string, ...werte: SQLInputValue[]): this {
    this.#sql.push(`(${sql})`);
    this.werte.push(...werte);
    return this;
  }
  /** Jedes Wort der Suche muss in mindestens einem der Ausdrücke vorkommen. */
  enthaelt(suche: string, ...ausdruecke: string[]): this {
    for (const wort of norm(suche).split(' ').filter(Boolean)) {
      this.und(ausdruecke.map((a) => `instr(norm(${a}), ?) > 0`).join(' OR '), ...ausdruecke.map(() => wort));
    }
    return this;
  }
  get where(): string {
    return this.#sql.length ? `WHERE ${this.#sql.join(' AND ')}` : '';
  }
}

export interface Seite {
  limit: number;
  offset: number;
}

export interface AnwendungsFilter {
  mittel?: string | undefined;
  wirkstoff?: string | undefined;
  kultur?: string | undefined;
  schadorganismus?: string | undefined;
  wirkungsbereich?: string | undefined;
  nur_haus_und_kleingarten?: boolean | undefined;
}

export class Abfragen {
  readonly #db: DatabaseSync;
  readonly #heute: string;

  /** @param heute Kalendertag in Deutschland (YYYY-MM-DD) */
  constructor(db: DatabaseSync, heute: string) {
    this.#db = db;
    this.#heute = heute;
  }

  #alle<T = Record<string, Wert>>(sql: string, ...werte: SQLInputValue[]): T[] {
    return this.#db.prepare(sql).all(...werte) as T[];
  }
  #eins<T = Record<string, Wert>>(sql: string, ...werte: SQLInputValue[]): T | undefined {
    return this.#db.prepare(sql).get(...werte) as T | undefined;
  }
  #text(liste: number, kode: Wert | undefined): string | null {
    if (kode === null || kode === undefined) return null;
    const z = this.#eins<{ text: string }>('SELECT text FROM kodetext WHERE kodeliste = ? AND kode = ?', liste, kode);
    return z?.text ?? String(kode);
  }

  // ---------------------------------------------------------------- Auflösung

  /**
   * Name oder Kode einer Kultur / eines Schadorganismus auflösen; bei Mehrdeutigkeit Kandidaten nennen.
   * Liefert mehrere Kodes, wenn das BVL denselben Namen doppelt führt (z. B. Kartoffelkäfer).
   */
  loeseKode(baum: Baum, eingabe: string): { kodes: string[]; name: string } {
    interface Kandidat {
      kode: string;
      name: string;
      anwendungen: number;
      untergruppen: number;
    }
    const liste = baum === 'kultur' ? 948 : 947;
    const art = baum === 'kultur' ? 'Kultur' : 'Schadorganismus';
    const finde = (b: Bedingungen) =>
      this.#alle<Kandidat>(
        `SELECT n.kode, n.text AS name,
           (SELECT count(*) FROM awg_${baum} a WHERE a.${baum} = n.kode AND a.ausgenommen = 'N') AS anwendungen,
           (SELECT count(*) FROM ${baum}_huelle h WHERE h.vorfahr = n.kode) - 1 AS untergruppen
         FROM ${baum}_name n ${b.und(`EXISTS (SELECT 1 FROM ${baum}_huelle h WHERE h.kode = n.kode)`).where}
         ORDER BY anwendungen DESC, n.text LIMIT 25`,
        ...b.werte,
      );
    const mitName = (ausdruck: string) =>
      finde(
        new Bedingungen().und(
          `n.kode IN (SELECT k.kode FROM kode k WHERE k.kodeliste = ${liste} AND k.sprache IN ('DE', 'GB', 'VA') AND norm(${ausdruck}) = ?)`,
          norm(eingabe),
        ),
      );
    const alsTreffer = (k: Kandidat[]) => ({ kodes: k.map((x) => x.kode), name: k[0]!.name });
    const gleicherName = (k: Kandidat[]) => k.length > 0 && new Set(k.map((x) => norm(x.name))).size === 1;

    const direkt = finde(new Bedingungen().und('n.kode = ?', eingabe.trim()));
    if (direkt.length) return alsTreffer(direkt);

    const exakt = mitName('k.kodetext');
    if (gleicherName(exakt) && exakt.some((k) => k.anwendungen || k.untergruppen)) return alsTreffer(exakt);

    // Ohne Klammerzusatz: "Getreide" → "Getreide (Gerste, Hafer, …)". Greift auch, wenn der reine Name zwar
    // existiert, aber nirgends verwendet wird ("Echter Mehltau" → "Echter Mehltau (Uncinula necator)" usw.).
    const varianten = mitName("substr(k.kodetext, 1, instr(k.kodetext, ' (') - 1)");
    if (!varianten.length && gleicherName(exakt)) return alsTreffer(exakt);
    if (!exakt.length && gleicherName(varianten)) return alsTreffer(varianten);

    let kandidaten = [...new Map([...varianten, ...exakt].map((k) => [k.kode, k])).values()];
    // Zweiter Durchlauf mit gekürzten Wörtern fängt Plural/Beugung ab ("Kartoffeln").
    for (const kuerzen of [0, 2]) {
      if (kandidaten.length) break;
      const suche = norm(eingabe)
        .split(' ')
        .map((w) => (w.length - kuerzen >= 4 ? w.slice(0, w.length - kuerzen) : w))
        .join(' ');
      kandidaten = finde(new Bedingungen().enthaelt(suche, 'n.text'));
    }
    if (kandidaten.length === 0) {
      throw new EingabeFehler(`${art} "${eingabe}" nicht gefunden. Mit search_kodes nach anderen Schreibweisen suchen.`);
    }
    throw new EingabeFehler(
      `${art} "${eingabe}" ist nicht eindeutig. Bitte mit dem passenden Kode erneut aufrufen (ggf. mehrere nacheinander): ` +
        kandidaten.map((k) => `${k.kode} = ${k.name} [${k.anwendungen} Anwendungen]`).join('; '),
    );
  }

  /** Kennnummer oder Handelsname eines zugelassenen oder abgelaufenen Mittels auflösen. */
  #loeseKennr(eingabe: string): string {
    const kennr = normKennr(eingabe);
    const quelle = 'SELECT kennr, mittelname FROM mittel UNION ALL SELECT kennr, mittelname FROM mittel_abgelaufen';
    if (kennr) {
      if (this.#eins(`SELECT 1 FROM (${quelle}) WHERE kennr = ?`, kennr)) return kennr;
      throw new EingabeFehler(`Keine Zulassung mit Kennnummer ${kennr} gefunden (Daten reichen bis Januar 2000 zurück).`);
    }
    // Aktuelle Zulassungen haben Vorrang vor gleichnamigen abgelaufenen.
    for (const tabelle of ['mittel', 'mittel_abgelaufen']) {
      const treffer = this.#alle<{ kennr: string }>(
        `SELECT kennr FROM ${tabelle} WHERE norm(mittelname) = ? ORDER BY zul_ende DESC`,
        norm(eingabe),
      );
      if (treffer.length === 1) return treffer[0]!.kennr;
      if (treffer.length > 1) {
        throw new EingabeFehler(
          `Mehrere Zulassungen für "${eingabe}". Bitte Kennnummer angeben: ${treffer.map((t) => t.kennr).join(', ')}`,
        );
      }
    }
    const b = new Bedingungen().enthaelt(eingabe, 'mittelname');
    const aehnlich = this.#alle(`SELECT kennr, mittelname FROM mittel ${b.where} ORDER BY mittelname LIMIT 20`, ...b.werte);
    throw new EingabeFehler(
      aehnlich.length
        ? `Kein Mittel heißt exakt "${eingabe}". Ähnlich: ${aehnlich.map((m) => `${m.mittelname} (${m.kennr})`).join('; ')}`
        : `Mittel "${eingabe}" nicht gefunden. Mit search_mittel (status "alle") suchen.`,
    );
  }

  #loeseWirkungsbereich(eingabe: string): string {
    const alle = this.#alle<{ kode: string; text: string }>('SELECT kode, text FROM kodetext WHERE kodeliste = 21');
    const n = norm(eingabe);
    const treffer = alle.find((w) => norm(w.kode) === n || norm(w.text) === n);
    if (treffer) return treffer.kode;
    throw new EingabeFehler(`Unbekannter Wirkungsbereich "${eingabe}". Möglich: ${alle.map((w) => w.text).join(', ')}`);
  }

  // ------------------------------------------------------------- Anwendungen

  /**
   * Bedingungen auf `awg a` + `mittel m`. Eine Zulassung für eine Gruppe (z. B. Getreide) gilt
   * auch für deren Mitglieder; Ausnahmen (ausgenommen = 'J') schlagen immer durch.
   */
  #anwendungsFilter(f: AnwendungsFilter): { b: Bedingungen; aufgeloest: Record<string, string>; teilweise: Bedingungen | null } {
    const aufgeloest: Record<string, string> = {};
    const basis = () => {
      const b = new Bedingungen().und('m.zul_ende >= ?', this.#heute).und('z.zul_ende >= ?', this.#heute);
      if (f.mittel) b.und('a.kennr = ?', kennr!);
      if (f.wirkstoff) b.und(`a.kennr IN (${WIRKSTOFF_KENNR(wirk!.where)})`, ...wirk!.werte);
      if (bereichKode) b.und('a.wirkungsbereich = ?', bereichKode);
      if (f.nur_haus_und_kleingarten) b.und("a.huk = 'J'");
      return b;
    };
    const kennr = f.mittel ? this.#loeseKennr(f.mittel) : undefined;
    if (kennr) {
      aufgeloest.mittel = kennr;
      if (!this.#eins('SELECT 1 FROM mittel WHERE kennr = ?', kennr)) {
        throw new EingabeFehler(`Mittel ${kennr} ist nicht mehr zugelassen; das BVL führt dafür keine Anwendungen. Siehe get_mittel.`);
      }
    }
    const wirk = f.wirkstoff ? this.#wirkstoffBedingung(f.wirkstoff) : undefined;
    const bereichKode = f.wirkungsbereich ? this.#loeseWirkungsbereich(f.wirkungsbereich) : undefined;

    const ziele: [Baum, string[]][] = [];
    if (f.kultur) {
      const k = this.loeseKode('kultur', f.kultur);
      ziele.push(['kultur', k.kodes]);
      aufgeloest.kultur = `${k.name} (${k.kodes.join(', ')})`;
    }
    if (f.schadorganismus) {
      const s = this.loeseKode('schadorg', f.schadorganismus);
      ziele.push(['schadorg', s.kodes]);
      aufgeloest.schadorganismus = `${s.name} (${s.kodes.join(', ')})`;
    }

    // Bewusst unkorrelierte IN-Mengen: SQLite berechnet sie einmal statt je Anwendung.
    const platz = (kodes: string[]) => kodes.map(() => '?').join(', ');
    const deckt = (baum: Baum, kodes: string[], ausgenommen: 'J' | 'N') =>
      `a.awg_id IN (SELECT t.awg_id FROM ${baum}_huelle h JOIN awg_${baum} t ON t.${baum} = h.vorfahr
                    WHERE h.kode IN (${platz(kodes)}) AND t.ausgenommen = '${ausgenommen}')`;
    const nurTeil = (baum: Baum, kodes: string[]) =>
      `a.awg_id IN (SELECT t.awg_id FROM ${baum}_huelle h JOIN awg_${baum} t ON t.${baum} = h.kode
                    WHERE h.vorfahr IN (${platz(kodes)}) AND t.ausgenommen = 'N')`;

    const b = basis();
    for (const [baum, kodes] of ziele) b.und(deckt(baum, kodes, 'N'), ...kodes).und(`NOT (${deckt(baum, kodes, 'J')})`, ...kodes);

    // Anwendungen, die nur Teile der gesuchten Gruppe abdecken: separat zählen, nicht untermischen.
    let teilweise: Bedingungen | null = null;
    if (ziele.length) {
      teilweise = basis();
      for (const [baum, kodes] of ziele) {
        teilweise.und(`${deckt(baum, kodes, 'N')} OR ${nurTeil(baum, kodes)}`, ...kodes, ...kodes);
        teilweise.und(`NOT (${deckt(baum, kodes, 'J')})`, ...kodes);
      }
      teilweise.und(`NOT (${ziele.map(([baum, kodes]) => deckt(baum, kodes, 'N')).join(' AND ')})`, ...ziele.flatMap(([, kodes]) => kodes));
    }
    return { b, aufgeloest, teilweise };
  }

  #wirkstoffBedingung(eingabe: string): Bedingungen {
    const b = /^\d{4}$/.test(eingabe.trim())
      ? new Bedingungen().und('w.wirknr = ?', eingabe.trim())
      : new Bedingungen().enthaelt(eingabe, 'w.wirkstoffname', "coalesce(w.wirkstoffname_en, '')");
    if (!this.#eins(`SELECT 1 FROM wirkstoff w ${b.where}`, ...b.werte)) {
      throw new EingabeFehler(`Wirkstoff "${eingabe}" nicht gefunden.`);
    }
    return b;
  }

  sucheAnwendungen(f: AnwendungsFilter & { teilgruppen?: boolean | undefined }, s: Seite) {
    if (!f.mittel && !f.kultur && !f.schadorganismus && !f.wirkstoff) {
      throw new EingabeFehler('Bitte mindestens mittel, wirkstoff, kultur oder schadorganismus angeben.');
    }
    const { b, aufgeloest, teilweise } = this.#anwendungsFilter(f);
    if (f.teilgruppen && !teilweise) throw new EingabeFehler('nur_teilgruppen braucht kultur oder schadorganismus.');
    const aktiv = f.teilgruppen ? teilweise! : b;
    const zeilen = this.#alle<AwgZeile>(
      `SELECT a.*, m.mittelname, z.zul_ende ${AWG_VON} ${aktiv.where} ORDER BY m.mittelname, a.awg_id LIMIT ? OFFSET ?`,
      ...aktiv.werte,
      s.limit,
      s.offset,
    );
    return {
      gesucht: aufgeloest,
      ...this.#seitenInfo(this.#zaehle(AWG_VON, aktiv), zeilen.length, s),
      weitere_nur_fuer_teilgruppen: teilweise && !f.teilgruppen ? this.#zaehle(AWG_VON, teilweise) || null : null,
      anwendungen: zeilen.map((a) => this.#anwendungKurz(a)),
    };
  }

  #anwendungKurz(a: AwgZeile) {
    return {
      awg_id: a.awg_id,
      kennr: a.kennr,
      mittel: a.mittelname,
      wirkungsbereich: this.#text(21, a.wirkungsbereich),
      ...this.#ziele(a.awg_id),
      anwendungsbereich: this.#text(4, a.anwendungsbereich),
      aufwand: this.#aufwand('awg_aufwand', a.awg_id),
      max_anwendungen: a.anwendungen_max_je_vegetation,
      kulturstadium_bbch: bereich(a.stadium_kultur_von, a.stadium_kultur_bis, { nurVon: 'ab', nurBis: 'bis' }),
      wartezeit: this.#wartezeiten(a.awg_id, true),
      anwender: a.anwenderkategorie,
      haus_und_kleingarten: a.huk === 'J',
      zugelassen_bis: a.zul_ende,
    };
  }

  #ziele(awgId: string) {
    const namen = (baum: Baum, ausgenommen: 'J' | 'N') =>
      this.#alle<{ text: string }>(
        `SELECT coalesce(n.text, t.${baum}) AS text FROM awg_${baum} t LEFT JOIN ${baum}_name n ON n.kode = t.${baum}
         WHERE t.awg_id = ? AND t.ausgenommen = ? ORDER BY t.sortier_nr`,
        awgId,
        ausgenommen,
      ).map((z) => z.text);
    return {
      kulturen: namen('kultur', 'N'),
      kulturen_ausgenommen: namen('kultur', 'J'),
      schadorganismen: namen('schadorg', 'N'),
      schadorganismen_ausgenommen: namen('schadorg', 'J'),
    };
  }

  #aufwand(tabelle: 'awg_aufwand' | 'awg_partner_aufwand', awgId: string, partner?: string): string[] {
    const zeilen = this.#alle(
      `SELECT * FROM ${tabelle} WHERE awg_id = ? ${partner ? 'AND partner_kennr = ?' : 'ORDER BY sortier_nr'}`,
      ...(partner ? [awgId, partner] : [awgId]),
    );
    return zeilen.map((z) => {
      const mittel = z.m_aufwand === null ? null : `${zahl(z.m_aufwand!)} ${this.#text(25, z.m_aufwand_einheit) ?? ''}`.trim();
      const wasser = bereich(z.w_aufwand_von ?? null, z.w_aufwand_bis ?? null, { nurVon: 'mind.', nurBis: 'max.' });
      const teile = [
        mittel,
        wasser && `in ${wasser} ${this.#text(25, z.w_aufwand_einheit) ?? ''} Wasser`,
        z.aufwandbedingung && `(${this.#text(28, z.aufwandbedingung)})`,
      ];
      return teile.filter(Boolean).join(' ');
    }).filter(Boolean);
  }

  #wartezeiten(awgId: string, kurz: boolean): string[] {
    return this.#alle('SELECT * FROM awg_wartezeit WHERE awg_id = ? ORDER BY sortier_nr', awgId).map((w) => {
      const ausgenommen = this.#alle<{ kultur: string }>(
        'SELECT DISTINCT kultur FROM awg_wartezeit_ausg_kultur WHERE awg_wartezeit_nr = ?',
        w.awg_wartezeit_nr!,
      ).map((k) => this.#text(948, k.kultur));
      const bem = w.gesetzt_wartezeit_bem;
      const wert = [
        w.gesetzt_wartezeit === null ? null : `${w.gesetzt_wartezeit} Tage`,
        bem && ((kurz && WARTEZEIT_KURZ[String(bem)]) || this.#text(89, bem)),
      ].filter(Boolean);
      const ziel = [
        this.#text(948, w.kultur),
        ausgenommen.length ? `ausgenommen ${ausgenommen.join(', ')}` : null,
        w.erlaeuterung && this.#text(235, w.erlaeuterung),
        w.anwendungsbereich && this.#text(4, w.anwendungsbereich),
      ].filter(Boolean);
      return `${ziel.join(', ')}: ${wert.join('; ') || 'keine Angabe'}`;
    });
  }

  anwendung(awgId: string) {
    const a = this.#eins<AwgZeile>(`SELECT a.*, m.mittelname, z.zul_ende ${AWG_VON} WHERE a.awg_id = ?`, awgId.trim().toUpperCase());
    if (!a) throw new EingabeFehler(`Anwendung "${awgId}" nicht gefunden. awg_id stammt aus search_anwendungen, z. B. 007472-60/01-012.`);
    const stadium = (art: 'kultur' | 'schadorg') => {
      const [von, bis, liste] = [a[`stadium_${art}_von`], a[`stadium_${art}_bis`], a[`stadium_${art}_kodeliste`]];
      const mitText = (kode: Wert = null) => {
        const text = kode === null || liste == null ? null : this.#text(Number(liste), kode);
        return text && text !== kode ? `${kode} (${text})` : kode;
      };
      return {
        bbch: bereich(mitText(von), mitText(bis), { nurVon: 'ab', nurBis: 'bis' }),
        bemerkung: a[`stadium_${art}_bem`],
      };
    };
    const abstand = bereich(a.aw_abstand_von, a.aw_abstand_bis, { nurVon: 'mind.', nurBis: 'max.' });
    return {
      awg_id: a.awg_id,
      kennr: a.kennr,
      mittel: a.mittelname,
      zugelassen_bis: a.zul_ende,
      abgelaufen: a.zul_ende < this.#heute || null,
      zulassungsart: a.genehmigung === 'J' ? 'Genehmigung für geringfügige Verwendung' : 'Zulassung',
      wirkungsbereich: this.#text(21, a.wirkungsbereich),
      einsatzgebiet: this.#text(11, a.einsatzgebiet),
      anwendungsbereich: this.#text(4, a.anwendungsbereich),
      anwender: a.anwenderkategorie,
      haus_und_kleingarten: a.huk === 'J',
      ...this.#ziele(a.awg_id),
      kultur_erlaeuterung: this.#text(35, a.kultur_erl),
      schadorganismus_erlaeuterung: this.#text(36, a.schadorg_erl),
      verwendungszweck: this.#alle('SELECT verwendungszweck AS v FROM awg_verwendungszweck WHERE awg_id = ?', a.awg_id).map((z) =>
        this.#text(31, z.v),
      ),
      kulturstadium: stadium('kultur'),
      schadorganismusstadium: stadium('schadorg'),
      zeitpunkt: this.#zeitpunkt(a.awg_id),
      technik: this.#text(27, a.anwendungstechnik),
      aufwand: this.#aufwand('awg_aufwand', a.awg_id),
      max_aufwand_pro_jahr: a.mittelaufwand === null ? null : `${zahl(a.mittelaufwand)} ${this.#text(25, a.aufwand_pro_jahr_einheit) ?? ''}`.trim(),
      max_anwendungen_je_befall: a.anwendungen_anz_je_befall,
      max_anwendungen_je_kultur_oder_jahr: a.anwendungen_max_je_vegetation,
      abstand_zwischen_anwendungen: abstand && `${abstand} ${this.#text(29, a.aw_abstand_einheit) ?? 'Tage'}`,
      wartezeit: this.#wartezeiten(a.awg_id, false),
      tankmischung_partner: this.#alle('SELECT * FROM awg_partner WHERE awg_id = ?', a.awg_id).map((p) => ({
        kennr: p.partner_kennr,
        mittel: this.#eins('SELECT mittelname FROM mittel WHERE kennr = ?', p.partner_kennr!)?.mittelname,
        art: this.#text(82, p.mischung_art),
        aufwand: this.#aufwand('awg_partner_aufwand', a.awg_id, String(p.partner_kennr)),
      })),
      bemerkungen: this.#alle('SELECT auflage_bem AS k FROM awg_bem WHERE awg_id = ?', a.awg_id).map((z) => this.#text(75, z.k)),
      auflagen_dieser_anwendung: this.#auflagen(a.awg_id),
      auflagen_des_mittels: this.#auflagen(a.kennr),
    };
  }

  #zeitpunkt(awgId: string): string {
    const verbinder: Record<string, string> = { UND: ' und ', ODER: ' oder ', BIS: ' bis ', ',': ', ', ';': '; ' };
    return this.#alle('SELECT * FROM awg_zeitpunkt WHERE awg_id = ? ORDER BY sortier_nr', awgId)
      .map((z, i) => (i === 0 ? '' : (verbinder[String(z.operand_zu_vorher)] ?? ', ')) + this.#text(30, z.zeitpunkt))
      .join('');
  }

  /** @param ebene Kennnummer (gilt fürs ganze Mittel) oder awg_id (gilt nur für die Anwendung) */
  #auflagen(ebene: string) {
    const zeilen = this.#alle('SELECT * FROM auflagen WHERE ebene = ? ORDER BY auflage, auflagenr', ebene).map((a) => ({
      bussgeldbewehrt: a.anwendbest === 'J',
      kode: a.auflage,
      text: this.#text(74, a.auflage),
      bedingung: this.#text(287, a.weitere_bedingung),
      kultur: this.#text(948, a.kultur),
      technik: this.#text(226, a.anwendungstechnik),
      abstand: a.abstand === null ? null : `${a.abstand} m`,
      reduzierte_abstaende: a.redu_abstand,
    }));
    const ohneArt = (bussgeld: boolean) =>
      zeilen.filter((z) => z.bussgeldbewehrt === bussgeld).map(({ bussgeldbewehrt: _, ...rest }) => rest);
    return {
      anwendungsbestimmungen_bussgeldbewehrt: ohneArt(true),
      sonstige_auflagen: ohneArt(false),
      hinweise: this.#alle('SELECT hinweis FROM hinweis WHERE ebene = ? ORDER BY hinweis', ebene).map((h) => ({
        kode: h.hinweis,
        text: this.#text(74, h.hinweis),
      })),
    };
  }

  // ------------------------------------------------------------------ Mittel

  sucheMittel(f: AnwendungsFilter & { name?: string | undefined; status: 'zugelassen' | 'abgelaufen' | 'alle' }, s: Seite) {
    const nachAnwendung = f.kultur || f.schadorganismus || f.wirkungsbereich || f.nur_haus_und_kleingarten;
    if (nachAnwendung && f.status !== 'zugelassen') {
      throw new EingabeFehler('Für abgelaufene Mittel gibt es keine Anwendungsdaten; Filter auf Kultur, Schadorganismus, Wirkungsbereich oder Haus- und Kleingarten nur mit status "zugelassen".');
    }
    let von = `FROM (
      SELECT kennr, mittelname, zul_erstmalig_am, zul_ende, NULL AS status, NULL AS aufbrauchfrist FROM mittel
      UNION ALL SELECT kennr, mittelname, zul_erstmalig_am, zul_ende, status, aufbrauchfrist FROM mittel_abgelaufen) m`;
    const b = new Bedingungen();
    let gesucht: Record<string, string> = {};
    let teilweise: number | null = null;
    if (nachAnwendung) {
      const filter = this.#anwendungsFilter(f);
      gesucht = filter.aufgeloest;
      b.und(`m.kennr IN (SELECT a.kennr ${AWG_VON} ${filter.b.where})`, ...filter.b.werte);
      if (filter.teilweise) {
        const t = new Bedingungen()
          .und(`m.kennr IN (SELECT a.kennr ${AWG_VON} ${filter.teilweise.where})`, ...filter.teilweise.werte)
          .und(`m.kennr NOT IN (SELECT a.kennr ${AWG_VON} ${filter.b.where})`, ...filter.b.werte);
        if (f.name) this.#namensfilter(t, f.name);
        teilweise = this.#zaehle(von, t) || null;
      }
    } else if (f.wirkstoff) {
      const w = this.#wirkstoffBedingung(f.wirkstoff);
      b.und(`m.kennr IN (${WIRKSTOFF_KENNR(w.where)})`, ...w.werte);
    }
    if (f.status === 'zugelassen') b.und('m.status IS NULL AND m.zul_ende >= ?', this.#heute);
    if (f.status === 'abgelaufen') b.und('m.status IS NOT NULL OR m.zul_ende < ?', this.#heute);
    if (f.name) this.#namensfilter(b, f.name);

    const zeilen = this.#alle<MittelZeile>(
      `SELECT m.* ${von} ${b.where} ORDER BY m.mittelname, m.zul_ende DESC LIMIT ? OFFSET ?`,
      ...b.werte,
      s.limit,
      s.offset,
    );
    return {
      gesucht,
      ...this.#seitenInfo(this.#zaehle(von, b), zeilen.length, s),
      weitere_mittel_nur_fuer_teilgruppen: teilweise,
      mittel: zeilen.map((m) => ({
        kennr: m.kennr,
        name: m.mittelname,
        ...this.#status(m),
        wirkstoffe: this.#wirkstoffe(m.kennr),
        wirkungsbereiche: this.#wirkungsbereiche(m.kennr),
      })),
    };
  }

  #namensfilter(b: Bedingungen, name: string): void {
    const kennr = normKennr(name);
    if (kennr) b.und('m.kennr = ?', kennr);
    else b.enthaelt(name, 'm.mittelname');
  }

  #status(m: MittelZeile) {
    const zugelassen = m.status === null && m.zul_ende >= this.#heute;
    return {
      zugelassen,
      zulassungsende: m.zul_ende,
      status: m.status ?? (zugelassen ? null : 'Zulassungsende überschritten'),
      aufbrauchfrist: m.aufbrauchfrist,
      aufbrauchfrist_abgelaufen: m.aufbrauchfrist === null ? null : m.aufbrauchfrist < this.#heute,
    };
  }

  #wirkstoffe(kennr: string): string[] {
    return this.#alle(
      `SELECT g.*, coalesce(w.wirkstoffname, g.wirknr) AS name, w.kategorie FROM wirkstoff_gehalt g
       LEFT JOIN wirkstoff w ON w.wirknr = g.wirknr WHERE g.kennr = ? ORDER BY name`,
      kennr,
    ).map((g) => {
      const einheit = this.#text(25, g.gehalt_einheit) ?? '';
      const gehalt = g.gehalt_rein_grundstruktur || g.gehalt_rein;
      const variante = g.wirkvar && g.wirkvar !== 'X00' ? this.#text(66, g.wirkvar) : null;
      return [
        g.name,
        gehalt ? `${zahl(gehalt)} ${einheit}`.trim() : null,
        variante && `(als ${variante}${g.gehalt_rein ? `: ${zahl(g.gehalt_rein)} ${einheit}`.trimEnd() : ''})`,
        g.gehalt_bio ? `[${zahl(g.gehalt_bio)} ${this.#text(25, g.gehalt_bio_einheit) ?? ''}]` : null,
        g.kategorie && g.kategorie !== 'Wirkstoff' ? `– ${g.kategorie}` : null,
      ]
        .filter(Boolean)
        .join(' ');
    });
  }

  #wirkungsbereiche(kennr: string) {
    return this.#alle('SELECT wirkungsbereich AS w FROM mittel_wirkbereich WHERE kennr = ?', kennr).map((z) => this.#text(21, z.w));
  }

  #firma(nr: Wert | undefined): string | null {
    if (nr === null || nr === undefined) return null;
    const a = this.#eins('SELECT * FROM adresse WHERE adresse_nr = ?', nr);
    if (!a) return String(nr);
    return [a.firmenname ?? a.anschrift_1, a.anschrift_5, a.anschrift_6, this.#text(3, a.land)].filter(Boolean).join(', ');
  }

  mittel(eingabe: string) {
    const kennr = this.#loeseKennr(eingabe);
    const m = this.#eins('SELECT * FROM mittel WHERE kennr = ?', kennr);
    if (!m) {
      const alt = this.#eins<MittelZeile & { formulierung_art: string }>('SELECT * FROM mittel_abgelaufen WHERE kennr = ?', kennr)!;
      return {
        kennr,
        name: alt.mittelname,
        ...this.#status(alt),
        erstmals_zugelassen: alt.zul_erstmalig_am,
        formulierung: this.#text(22, alt.formulierung_art),
        wirkstoffe: this.#wirkstoffe(kennr),
        aktuelle_zulassungen_gleichen_namens: this.#alle(
          'SELECT kennr, zul_ende FROM mittel WHERE norm(mittelname) = ?',
          norm(alt.mittelname),
        ),
      };
    }
    const kodes = (tabelle: string, spalte: string, liste: number) =>
      this.#alle(`SELECT ${spalte} AS k FROM ${tabelle} WHERE kennr = ? ORDER BY 1`, kennr).map((z) => `${z.k}: ${this.#text(liste, z.k)}`);
    const anwendungen = this.#eins('SELECT count(*) AS n FROM awg WHERE kennr = ?', kennr)!.n;
    return {
      kennr,
      name: m.mittelname,
      ...this.#status({ ...(m as unknown as MittelZeile), status: null, aufbrauchfrist: null }),
      erstmals_zugelassen: m.zul_erstmalig_am,
      geringes_risiko: m.mittel_mit_geringem_risiko === null ? null : m.mittel_mit_geringem_risiko === 'J',
      formulierung: this.#text(22, m.formulierung_art),
      wirkstoffe: this.#wirkstoffe(kennr),
      wirkungsbereiche: this.#wirkungsbereiche(kennr),
      zulassungsinhaber: this.#firma(
        this.#eins("SELECT antragsteller_nr AS nr FROM antrag WHERE kennr = ? AND antragnr = '00'", kennr)?.nr,
      ),
      weitere_vertriebsfirmen: this.#alle('SELECT vertriebsfirma_nr AS nr FROM mittel_vertrieb WHERE kennr = ?', kennr).map((v) =>
        this.#firma(v.nr),
      ),
      ghs: {
        signalwort: this.#alle('SELECT signalwort AS k FROM ghs_signalwoerter WHERE kennr = ?', kennr).map((z) => this.#text(76, z.k)),
        piktogramme: kodes('ghs_gefahrensymbole', 'gefahrensymbol', 40),
        gefahrenhinweise: kodes('ghs_gefahrenhinweise', 'gefahrenhinweis', 70),
        sicherheitshinweise: kodes('ghs_sicherheitshinweise', 'sicherheitshinweis', 71),
      },
      auflagen_des_mittels: this.#auflagen(kennr),
      packungen: this.#alle('SELECT * FROM mittel_abpackung WHERE kennr = ?', kennr).map((p) =>
        [
          p.anzahl && String(p.anzahl) !== '1' ? `${p.anzahl} x` : null,
          p.menge && String(p.menge).replace(/\s+/g, ' '),
          this.#text(25, p.inhalt_einheit),
          this.#text(61, p.verpackungsart),
          p.verpackungsmaterial && `(${this.#text(62, p.verpackungsmaterial)})`,
          p.nichtberufliche_anwender === 'J' ? '– auch nichtberufliche Anwender' : null,
        ]
          .filter(Boolean)
          .join(' '),
      ),
      anwendungen_anzahl: anwendungen,
      gueltige_parallelimporte: this.#eins(
        'SELECT count(*) AS n FROM parallelimport_gueltig WHERE pi_referenz_kennr = ? AND gueltig >= ?',
        kennr,
        this.#heute,
      )!.n,
    };
  }

  // --------------------------------------------------------------- Sonstiges

  sucheWirkstoffe(name: string, s: Seite) {
    const b = this.#wirkstoffBedingung(name);
    const von = 'FROM wirkstoff w';
    const zeilen = this.#alle(
      `SELECT w.*, (SELECT count(DISTINCT g.kennr) FROM wirkstoff_gehalt g JOIN mittel m ON m.kennr = g.kennr
                    WHERE g.wirknr = w.wirknr AND m.zul_ende >= ?) AS zugelassene_mittel
       ${von} ${b.where} ORDER BY w.wirkstoffname LIMIT ? OFFSET ?`,
      this.#heute,
      ...b.werte,
      s.limit,
      s.offset,
    );
    return {
      ...this.#seitenInfo(this.#zaehle(von, b), zeilen.length, s),
      wirkstoffe: zeilen.map((w) => ({
        wirknr: w.wirknr,
        name: w.wirkstoffname,
        name_en: w.wirkstoffname_en,
        kategorie: w.kategorie,
        eu_genehmigt: w.genehmigt === 'J' ? true : w.genehmigt === 'N' ? false : w.genehmigt,
        zugelassene_mittel: w.zugelassene_mittel,
      })),
    };
  }

  sucheParallelimporte(f: { suche?: string | undefined; importeur?: string | undefined; status: 'gueltig' | 'abgelaufen' }, s: Seite) {
    const b = new Bedingungen();
    const kennr = f.suche ? normKennr(f.suche) : null;
    if (kennr) b.und('p.pi_referenz_kennr = ?', kennr);
    else if (f.suche) b.enthaelt(f.suche, "coalesce(p.pi_mittelname, '')", "coalesce(p.mittelname, '')");
    if (f.importeur) b.enthaelt(f.importeur, "coalesce(p.importeur_txt, '')");
    const spalten = 'pi_referenz_kennr, pi_kennziffer, pi_mittelname, mittelname, importeur_txt, gueltig, bescheid_datum';
    // Zwischen zwei Monatsständen abgelaufene Importe stehen noch in der "gültig"-Tabelle.
    const von =
      f.status === 'gueltig'
        ? `FROM (SELECT ${spalten} FROM parallelimport_gueltig WHERE gueltig >= '${this.#heute}') p`
        : `FROM (SELECT ${spalten} FROM parallelimport_abgelaufen
                 UNION ALL SELECT ${spalten} FROM parallelimport_gueltig WHERE gueltig < '${this.#heute}') p`;
    const zeilen = this.#alle(
      `SELECT p.* ${von} ${b.where} ORDER BY p.pi_mittelname, p.gueltig DESC LIMIT ? OFFSET ?`,
      ...b.werte,
      s.limit,
      s.offset,
    );
    return {
      ...this.#seitenInfo(this.#zaehle(von, b), zeilen.length, s),
      parallelimporte: zeilen.map((p) => ({
        nummer: `${p.pi_referenz_kennr}/${p.pi_kennziffer}`,
        name: p.pi_mittelname,
        referenzmittel: p.mittelname,
        referenz_kennr: p.pi_referenz_kennr,
        importeur: p.importeur_txt,
        gueltig_bis: p.gueltig,
        bescheid_vom: p.bescheid_datum,
      })),
    };
  }

  sucheZusatzUndStaerkungsmittel(f: { name?: string | undefined; art: 'zusatzstoff' | 'staerkungsmittel' }, s: Seite) {
    const tabelle = f.art === 'zusatzstoff' ? 'zusatzstoff' : 'staerkung';
    const b = new Bedingungen();
    if (f.name) this.#namensfilter(b, f.name);
    const von = `FROM ${tabelle} m`;
    const zeilen = this.#alle(`SELECT m.* ${von} ${b.where} ORDER BY m.mittelname LIMIT ? OFFSET ?`, ...b.werte, s.limit, s.offset);
    return {
      ...this.#seitenInfo(this.#zaehle(von, b), zeilen.length, s),
      mittel: zeilen.map((m) => ({
        kennr: m.kennr,
        name: m.mittelname,
        genehmigt_oder_angemeldet_am: m.genehmigung_am,
        genehmigungsende: m.genehmigungsende,
        abgelaufen: m.genehmigungsende ? m.genehmigungsende < this.#heute || null : null,
        inhaber: this.#firma(m.antragsteller_nr),
        weitere_vertriebsfirmen: this.#alle(`SELECT vertriebsfirma_nr AS nr FROM ${tabelle}_vertrieb WHERE kennr = ?`, m.kennr!).map(
          (v) => this.#firma(v.nr),
        ),
      })),
    };
  }

  sucheKodes(f: { art: 'kultur' | 'schadorganismus' | 'auflage' | number; suche: string }, s: Seite) {
    const liste = typeof f.art === 'number' ? f.art : { kultur: 948, schadorganismus: 947, auflage: 74 }[f.art];
    const listenname = this.#eins('SELECT listenname FROM kodeliste WHERE kodeliste = ?', liste)?.listenname;
    if (!listenname) throw new EingabeFehler(`Kodeliste ${liste} existiert nicht. Übersicht: query_tabelle mit tabelle "kodeliste".`);
    const baum: Baum | null = liste === 948 ? 'kultur' : liste === 947 ? 'schadorg' : null;
    const b = new Bedingungen()
      .und('t.kodeliste = ?', liste)
      .enthaelt(
        f.suche,
        't.kode',
        't.text',
        // Auch englische und lateinische Bezeichnungen durchsuchen.
        "(SELECT group_concat(k.kodetext, ' ') FROM kode k WHERE k.kodeliste = t.kodeliste AND k.kode = t.kode AND k.sprache IN ('GB', 'VA'))",
      );
    if (baum) b.und(`EXISTS (SELECT 1 FROM ${baum}_huelle h WHERE h.kode = t.kode)`);
    const von = 'FROM kodetext t';
    const zeilen = this.#alle<{ kode: string; text: string; gesperrt: string | null }>(
      `SELECT t.* ${von} ${b.where} ORDER BY norm(t.text) = ? DESC, length(t.text), t.kode LIMIT ? OFFSET ?`,
      ...b.werte,
      norm(f.suche),
      s.limit,
      s.offset,
    );
    const verwandt = (kode: string, gesucht: string, gegeben: string) =>
      this.#alle<{ t: string }>(
        `SELECT n.kode || ' = ' || n.text AS t FROM ${baum}_gruppe g JOIN ${baum}_name n ON n.kode = g.${gesucht}
         WHERE g.${gegeben} = ? ORDER BY n.text`,
        kode,
      ).map((z) => z.t);
    return {
      kodeliste: `${liste}: ${listenname}`,
      ...this.#seitenInfo(this.#zaehle(von, b), zeilen.length, s),
      kodes: zeilen.map((z) => {
        const kinder = baum ? verwandt(z.kode, baum, `${baum}_gruppe`) : [];
        return {
          kode: z.kode,
          text: z.text,
          fuer_neue_zulassungen_gesperrt: z.gesperrt === 'J' || null,
          uebergeordnet: baum ? verwandt(z.kode, `${baum}_gruppe`, baum) : null,
          untergeordnet: kinder.slice(0, 15),
          untergeordnet_weitere: kinder.length > 15 ? kinder.length - 15 : null,
        };
      }),
    };
  }

  /** Generischer Zugriff auf jede der API-Tabellen; Bezeichner werden gegen das Schema geprüft. */
  tabelle(
    f: { tabelle: string; gleich?: Record<string, string | number | null> | undefined; enthaelt?: Record<string, string> | undefined; spalten?: string[] | undefined },
    s: Seite,
  ) {
    const schema = Object.hasOwn(TABELLEN, f.tabelle) ? TABELLEN[f.tabelle]! : undefined;
    if (!schema) throw new EingabeFehler(`Unbekannte Tabelle "${f.tabelle}". Möglich: ${Object.keys(TABELLEN).join(', ')}`);
    const spalte = (name: string) => {
      if (!Object.hasOwn(schema.spalten, name)) {
        throw new EingabeFehler(`Tabelle ${f.tabelle} hat keine Spalte "${name}". Möglich: ${Object.keys(schema.spalten).join(', ')}`);
      }
      return name;
    };
    const b = new Bedingungen();
    for (const [name, wert] of Object.entries(f.gleich ?? {})) b.und(`${spalte(name)} IS ?`, wert);
    for (const [name, wert] of Object.entries(f.enthaelt ?? {})) b.enthaelt(wert, `coalesce(${spalte(name)}, '')`);
    const von = `FROM ${f.tabelle}`;
    const auswahl = f.spalten?.length ? f.spalten.map(spalte).join(', ') : '*';
    const zeilen = this.#alle(`SELECT ${auswahl} ${von} ${b.where} ORDER BY rowid LIMIT ? OFFSET ?`, ...b.werte, s.limit, s.offset);
    return { ...this.#seitenInfo(this.#zaehle(von, b), zeilen.length, s), zeilen };
  }

  zeilenzahl(tabelle: string): number {
    return Number(this.#eins(`SELECT count(*) AS n FROM ${tabelle}`)!.n);
  }

  #zaehle(von: string, b: Bedingungen): number {
    return Number(this.#eins(`SELECT count(*) AS n ${von} ${b.where}`, ...b.werte)!.n);
  }

  #seitenInfo(gesamt: number, geliefert: number, s: Seite) {
    const naechster = s.offset + geliefert;
    return { treffer_gesamt: gesamt, geliefert, naechster_offset: geliefert > 0 && naechster < gesamt ? naechster : null };
  }
}

interface MittelZeile {
  kennr: string;
  mittelname: string;
  zul_erstmalig_am: string;
  zul_ende: string;
  status: string | null;
  aufbrauchfrist: string | null;
}

interface AwgZeile extends Record<string, Wert> {
  awg_id: string;
  kennr: string;
  mittelname: string;
  zul_ende: string;
  aw_abstand_von: Wert;
  aw_abstand_bis: Wert;
  stadium_kultur_von: Wert;
  stadium_kultur_bis: Wert;
  mittelaufwand: Wert;
}

const AWG_VON = 'FROM awg a JOIN mittel m ON m.kennr = a.kennr JOIN awg_zulassung z ON z.awg_id = a.awg_id';
const WIRKSTOFF_KENNR = (where: string) =>
  `SELECT g.kennr FROM wirkstoff_gehalt g JOIN wirkstoff w ON w.wirknr = g.wirknr ${where}`;

const zahl = (w: string | number) => Number(w).toLocaleString('de-DE', { maximumFractionDigits: 10, useGrouping: false });

/** "24345-72" oder "024345-72" → "024345-72"; null, wenn es keine Kennnummer ist. */
function normKennr(eingabe: string): string | null {
  const m = /^([0-9A-Z]{4,6})-(\d{2})$/.exec(eingabe.trim().toUpperCase());
  return m && /\d/.test(m[1]!) ? `${m[1]!.padStart(6, '0')}-${m[2]}` : null;
}
