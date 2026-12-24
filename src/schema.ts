// GENERIERT von scripts/generate-schema.mjs – nicht von Hand ändern.
export type Spaltentyp = 'text' | 'zahl' | 'datum';
export interface Tabelle {
  beschreibung: string;
  spalten: Record<string, Spaltentyp>;
}

export const TABELLEN: Record<string, Tabelle> = {
  "adresse": {
    "beschreibung": "Liefert eine Liste aller Adressen und Namen von Vertriebsfirmen/Antragstellern/Importeuren von Pflanzenschutzmitteln.",
    "spalten": {
      "adresse_nr": "zahl",
      "anschrift_1": "text",
      "anschrift_2": "text",
      "anschrift_3": "text",
      "anschrift_4": "text",
      "anschrift_5": "text",
      "anschrift_6": "text",
      "ansprechpartner": "text",
      "e_mail": "text",
      "fax": "text",
      "firma": "text",
      "firmenname": "text",
      "land": "text",
      "telefon": "text"
    }
  },
  "antrag": {
    "beschreibung": "Liefert die Zulassungsanträge und Antragsteller zu aktuell gültigen Pflanzenschutzmitteln (im Endpunkt /mittel).",
    "spalten": {
      "antragnr": "text",
      "antragsteller": "text",
      "antragsteller_nr": "zahl",
      "kennr": "text"
    }
  },
  "auflage_redu": {
    "beschreibung": "Liefert eine Liste der Auflagen mit reduzierten Abständen bei verwendeten Geräten verschiedener Abdriftminderungsklassen.",
    "spalten": {
      "auflagenr": "zahl",
      "kategorie": "text",
      "redu_abstand": "text"
    }
  },
  "auflagen": {
    "beschreibung": "Liefert die Liste aller gesetzlichen Auflagen zu Mitteln und Anwendungen.",
    "spalten": {
      "abstand": "zahl",
      "anwendbest": "text",
      "anwendungstechnik": "text",
      "auflage": "text",
      "auflagenr": "zahl",
      "ebene": "text",
      "kultur": "text",
      "redu_abstand": "text",
      "weitere_bedingung": "text"
    }
  },
  "awg": {
    "beschreibung": "Liefert eine Liste aller zugelassenen Anwendungen.",
    "spalten": {
      "antragnr": "text",
      "anwenderkategorie": "text",
      "anwendungen_anz_je_befall": "zahl",
      "anwendungen_max_je_vegetation": "zahl",
      "anwendungsbereich": "text",
      "anwendungstechnik": "text",
      "aufwand_pro_jahr_einheit": "text",
      "awgnr": "text",
      "awg_id": "text",
      "aw_abstand_bis": "zahl",
      "aw_abstand_einheit": "text",
      "aw_abstand_von": "zahl",
      "einsatzgebiet": "text",
      "genehmigung": "text",
      "huk": "text",
      "kennr": "text",
      "kultur_erl": "text",
      "mittelaufwand": "zahl",
      "schadorg_erl": "text",
      "stadium_kultur_bem": "text",
      "stadium_kultur_bis": "text",
      "stadium_kultur_kodeliste": "zahl",
      "stadium_kultur_von": "text",
      "stadium_schadorg_bem": "text",
      "stadium_schadorg_bis": "text",
      "stadium_schadorg_kodeliste": "zahl",
      "stadium_schadorg_von": "text",
      "wirkungsbereich": "text"
    }
  },
  "awg_aufwand": {
    "beschreibung": "Liefert eine Zuordnung von Anwendungen ({awg_id}) auf vorgeschriebene Aufwände/Mengen von Pflanzenschutzmittel und Wasser bei dieser Anwendung.",
    "spalten": {
      "aufwandbedingung": "text",
      "awg_id": "text",
      "m_aufwand": "zahl",
      "m_aufwand_einheit": "text",
      "sortier_nr": "zahl",
      "w_aufwand_bis": "zahl",
      "w_aufwand_einheit": "text",
      "w_aufwand_von": "zahl"
    }
  },
  "awg_bem": {
    "beschreibung": "Liefert eine Liste von Bemerkungen/Erläuterungen zu Anwendungen.",
    "spalten": {
      "auflage_bem": "text",
      "auflage_bereich": "text",
      "awg_id": "text"
    }
  },
  "awg_kultur": {
    "beschreibung": "Liefert eine Zuordnung von Anwendungen zu Kulturen.",
    "spalten": {
      "ausgenommen": "text",
      "awg_id": "text",
      "kultur": "text",
      "sortier_nr": "zahl"
    }
  },
  "awg_partner": {
    "beschreibung": "Liefert die Zuordnung von Anwendungen zu Partnermitteln, die gemeinsam verwendet werden dürfen, zum Beipiel als Tankmischungen.",
    "spalten": {
      "awg_id": "text",
      "mischung_art": "text",
      "partner_kennr": "text"
    }
  },
  "awg_partner_aufwand": {
    "beschreibung": "Liefert die Zuordnung von Anwendungen zu einem Partnermittel inklusive dem maximalen Aufwand.",
    "spalten": {
      "aufwandbedingung": "text",
      "awg_id": "text",
      "m_aufwand": "zahl",
      "m_aufwand_einheit": "text",
      "partner_kennr": "text"
    }
  },
  "awg_schadorg": {
    "beschreibung": "Liefert eine Zuordnung von Anwendungen zu Schadorganismen.",
    "spalten": {
      "ausgenommen": "text",
      "awg_id": "text",
      "schadorg": "text",
      "sortier_nr": "zahl"
    }
  },
  "awg_verwendungszweck": {
    "beschreibung": "Liefert die Zuordnung der Anwendungen zu Verwendungszwecken des assoziierten Mittels.",
    "spalten": {
      "awg_id": "text",
      "verwendungszweck": "text"
    }
  },
  "awg_wartezeit": {
    "beschreibung": "Liefert die Zuordnung von Anwendungen zu Wartezeiten in Tagen für eine bestimmte Kultur, bis die Anwendung erneut durchgeführt werden kann.",
    "spalten": {
      "anwendungsbereich": "text",
      "awg_id": "text",
      "awg_wartezeit_nr": "zahl",
      "erlaeuterung": "text",
      "gesetzt_wartezeit": "zahl",
      "gesetzt_wartezeit_bem": "text",
      "kultur": "text",
      "sortier_nr": "zahl"
    }
  },
  "awg_wartezeit_ausg_kultur": {
    "beschreibung": "Liefert die Zuordnung von Anwendungswartezeiten auf Kulturen, die für diese Wartezeit ausgenommen sind.",
    "spalten": {
      "awg_wartezeit_nr": "zahl",
      "kultur": "text"
    }
  },
  "awg_zeitpunkt": {
    "beschreibung": "Liefert die Zuordnung von Anwendungen zu Zeitpunkten.",
    "spalten": {
      "awg_id": "text",
      "operand_zu_vorher": "text",
      "sortier_nr": "zahl",
      "zeitpunkt": "text"
    }
  },
  "awg_zulassung": {
    "beschreibung": "Liefert die Zuordnung von Anwendungen zu ihrem Zulassungsende.",
    "spalten": {
      "awg_id": "text",
      "zul_ende": "datum"
    }
  },
  "ghs_gefahrenhinweise": {
    "beschreibung": "Liefert eine Zuordnung von Mitteln zu ihren Gefahrenhinweisen.",
    "spalten": {
      "gefahrenhinweis": "text",
      "kennr": "text"
    }
  },
  "ghs_gefahrensymbole": {
    "beschreibung": "Liefert eine Zuordnung von Mitteln zu ihren Gefahrensymbolen.",
    "spalten": {
      "gefahrensymbol": "text",
      "kennr": "text"
    }
  },
  "ghs_sicherheitshinweise": {
    "beschreibung": "Liefert eine Zuordnung von Mitteln zu ihren Sicherheitshinweisen.",
    "spalten": {
      "kennr": "text",
      "sicherheitshinweis": "text"
    }
  },
  "ghs_signalwoerter": {
    "beschreibung": "Liefert eine Zuordnung von Mitteln zu ihren Signalwörtern.",
    "spalten": {
      "kennr": "text",
      "signalwort": "text"
    }
  },
  "hinweis": {
    "beschreibung": "Liefert eine Zuordnung von Ebenen (Mitteln und Anwendungen) zu Hinweisen.",
    "spalten": {
      "ebene": "text",
      "hinweis": "text"
    }
  },
  "kode": {
    "beschreibung": "Liefert die Zuordnung von Kodes, Kodelisten und Sprache auf den Kodetext.",
    "spalten": {
      "kode": "text",
      "kodeliste": "zahl",
      "kodetext": "text",
      "sperre": "text",
      "sprache": "text"
    }
  },
  "kodeliste": {
    "beschreibung": "Liefert eine Auflistung der Kodelisten inklusive dem Listennamen, also der testlichen Beschreibung wofür die Liste steht.",
    "spalten": {
      "kodeliste": "zahl",
      "listenname": "text"
    }
  },
  "kodeliste_feldname": {
    "beschreibung": "Liefert eine Zuordnung von Kodelistennummer auf die Tabelle und das Feld in dem diese Kodeliste verwendet wird.",
    "spalten": {
      "feldname": "text",
      "kodeliste": "zahl",
      "tabelle": "text"
    }
  },
  "kultur_gruppe": {
    "beschreibung": "Liefert eine Liste der Kulturen und der korrespondierenden Kulturgruppe.",
    "spalten": {
      "kultur": "text",
      "kultur_gruppe": "text"
    }
  },
  "mittel": {
    "beschreibung": "Liefert eine Liste aller zugelassenen Pflanzeschutzmittel.",
    "spalten": {
      "formulierung_art": "text",
      "kennr": "text",
      "mittelname": "text",
      "mittel_mit_geringem_risiko": "text",
      "versuchsbez": "text",
      "zul_ende": "datum",
      "zul_erstmalig_am": "datum"
    }
  },
  "mittel_abgelaufen": {
    "beschreibung": "Liefert eine Liste der abgelaufenen Pflanzenschutzmittel, inklusive Aufbrauchfrist.",
    "spalten": {
      "aufbrauchfrist": "datum",
      "formulierung_art": "text",
      "kennr": "text",
      "mittelname": "text",
      "status": "text",
      "zul_ende": "datum",
      "zul_erstmalig_am": "datum"
    }
  },
  "mittel_abpackung": {
    "beschreibung": "Liefert eine Liste der Packungsinformationen für Mittel.",
    "spalten": {
      "anzahl": "text",
      "inhalt_einheit": "text",
      "kennr": "text",
      "menge": "text",
      "nichtberufliche_anwender": "text",
      "verpackungsart": "text",
      "verpackungsmaterial": "text"
    }
  },
  "mittel_gefahren_symbol": {
    "beschreibung": "Liefert eine Zuordnung von Mitteln zu Gefahrensymbolen.",
    "spalten": {
      "gefahren_symbol": "text",
      "kennr": "text"
    }
  },
  "mittel_vertrieb": {
    "beschreibung": "Liefert die Zuordnung von Mitteln zu Vetriebsfirmen dieser Mittel.",
    "spalten": {
      "kennr": "text",
      "vertriebsfirma": "text",
      "vertriebsfirma_nr": "zahl"
    }
  },
  "mittel_wirkbereich": {
    "beschreibung": "Liefert eine Liste von Zuordnungen von Mitteln zu Wirkbereichen.",
    "spalten": {
      "kennr": "text",
      "wirkungsbereich": "text"
    }
  },
  "parallelimport_abgelaufen": {
    "beschreibung": "Liefert eine Liste der abgelaufenen Parallelimporte (Mittel aus anderen Ländern die identisch sind zu in Deutschland zugelassenen Mitteln) zu ihren Referenzmitteln.",
    "spalten": {
      "bescheid_datum": "datum",
      "bescheinigung": "text",
      "gueltig": "datum",
      "importeur": "text",
      "importeur_nr": "zahl",
      "importeur_txt": "text",
      "mittelname": "text",
      "pi_bescheidnr": "text",
      "pi_kennziffer": "text",
      "pi_mittelname": "text",
      "pi_psmnr": "text",
      "pi_referenz_kennr": "text",
      "pi_status": "text"
    }
  },
  "parallelimport_gueltig": {
    "beschreibung": "Liefert eine Liste der gültigen Parallelimporte (Mittel aus anderen Ländern die identisch sind zu in Deutschland zugelassenen Mitteln) zu ihren Referenzmitteln.",
    "spalten": {
      "bescheid_datum": "datum",
      "bescheinigung": "text",
      "gueltig": "datum",
      "importeur": "text",
      "importeur_nr": "zahl",
      "importeur_txt": "text",
      "mittelname": "text",
      "pi_bescheidnr": "text",
      "pi_kennziffer": "text",
      "pi_mittelname": "text",
      "pi_psmnr": "text",
      "pi_referenz_kennr": "text",
      "pi_status": "text"
    }
  },
  "schadorg_gruppe": {
    "beschreibung": "Liefert eine Liste der Schadorganismen und der korrespondierenden Schadorganismengruppe.",
    "spalten": {
      "schadorg": "text",
      "schadorg_gruppe": "text"
    }
  },
  "staerkung": {
    "beschreibung": "Liefert eine Liste von zugelassenen Stärkungsmitteln.",
    "spalten": {
      "antragsteller": "text",
      "antragsteller_nr": "zahl",
      "genehmigung_am": "datum",
      "kennr": "text",
      "mittelname": "text"
    }
  },
  "staerkung_vertrieb": {
    "beschreibung": "Liefert eine Zuordnung von Stärungsmitteln auf die Vertriebsfirmen der Stärkungsmittel.",
    "spalten": {
      "kennr": "text",
      "vertriebsfirma": "text",
      "vertriebsfirma_nr": "zahl"
    }
  },
  "stand": {
    "beschreibung": "Liefert das Release-Datum für den aktuellen Datenbestand.",
    "spalten": {
      "datum": "datum"
    }
  },
  "wirkstoff": {
    "beschreibung": "Liefert eine Liste von zugelassenen Wirkstoffen.",
    "spalten": {
      "genehmigt": "text",
      "kategorie": "text",
      "wirknr": "text",
      "wirkstoffname": "text",
      "wirkstoffname_en": "text"
    }
  },
  "wirkstoff_gehalt": {
    "beschreibung": "Liefert eine Zuordnung der Mittel und des korrespondierenden Wirkstoffgehalts.",
    "spalten": {
      "gehalt_bio": "zahl",
      "gehalt_bio_einheit": "text",
      "gehalt_einheit": "text",
      "gehalt_rein": "zahl",
      "gehalt_rein_grundstruktur": "zahl",
      "kennr": "text",
      "wirknr": "text",
      "wirkvar": "text"
    }
  },
  "zusatzstoff": {
    "beschreibung": "Liefert eine Liste der Zusatzstoffe zu Mitteln.",
    "spalten": {
      "antragsteller": "text",
      "antragsteller_nr": "zahl",
      "genehmigungsende": "datum",
      "genehmigung_am": "datum",
      "kennr": "text",
      "mittelname": "text"
    }
  },
  "zusatzstoff_vertrieb": {
    "beschreibung": "Liefert eine Zuordnung von Zusatzstoffen auf die Vertriebsfirmen der Zusatzstoffe.",
    "spalten": {
      "kennr": "text",
      "vertriebsfirma": "text",
      "vertriebsfirma_nr": "zahl"
    }
  }
};
