# <img src="assets/logo.svg" width="32" alt=""> BVL MCP (bvl-psm-mcp)

[![bvl-mcp auf Glama](https://glama.ai/mcp/servers/danfernau/bvl-mcp/badges/score.svg)](https://glama.ai/mcp/servers/danfernau/bvl-mcp)

[![BVL MCP server](https://mcprush.com/badge/bvl-mcp/card.svg)](https://mcprush.com/to/bvl-mcp?ref=badge)

MCP-Server für die amtlichen Pflanzenschutzmittel-Zulassungsdaten in Deutschland ([PSM-API des BVL](https://psm-api.bvl.bund.de/)). Kein API-Key nötig, nur lesend. Inoffiziell, nicht vom BVL.

![BVL PSM-API → bvl-psm-mcp → KI-Assistent → Beispiele](assets/ablauf.svg)

<sub>ChatGPT, Claude und Microsoft 365 Copilot sind Marken ihrer Inhaber. Logos: [Lobe Icons](https://github.com/lobehub/lobe-icons) (MIT).</sub>

## Anwendungsfälle

Fragen in normaler Sprache an den KI-Assistenten:

| Wer | Frage | Tools |
| --- | --- | --- |
| Landwirtschaft, Obst- und Weinbau | „Was darf ich in Äpfeln gegen Blattläuse einsetzen? Wartezeit?“ | `search_anwendungen`, `get_anwendung` |
| Haus- und Kleingarten | „Was ist bei Tomaten im Hausgarten gegen Blattläuse zugelassen?“ | `search_anwendungen` (`nur_haus_und_kleingarten`) |
| Pflanzenbauberatung | „Welche Gewässerabstände und Auflagen gelten für diese Anwendung?“ | `get_anwendung`, `search_kodes` |
| Handel | „Ist das Mittel noch zugelassen? Bis wann läuft die Aufbrauchfrist?“ | `search_mittel`, `get_mittel` |
| Handel, Kontrolle | „Welche gültigen Parallelimporte gibt es zu Roundup?“ | `search_parallelimporte` |
| Hersteller, Marktanalyse | „Welche Mittel enthalten Glyphosat? Welche sind ausgelaufen?“ | `search_wirkstoffe`, `search_mittel` |
| Ökolandbau, Beratung | „Welche Zusatzstoffe und Pflanzenstärkungsmittel gibt es?“ | `search_zusatz_und_staerkungsmittel` |
| Software, Forschung | „Gib mir die Rohdaten der Tabelle `awg_aufwand`.“ | `query_tabelle`, `get_datenstand` |

Der Server liest nur. Er ersetzt weder Pflanzenschutzberatung noch Gebrauchsanleitung.

## Setup

Node ≥ 22.13.

```sh
claude mcp add bvl-psm -- npx -y bvl-psm-mcp
```

Claude Desktop & andere Clients:

```json
{ "mcpServers": { "bvl-psm": { "command": "npx", "args": ["-y", "bvl-psm-mcp"] } } }
```

Docker (Volume hält den Datencache):

```sh
docker build -t bvl-psm-mcp https://github.com/danfernau/bvl-mcp.git
claude mcp add bvl-psm -- docker run -i --rm -v bvl-psm-mcp:/data bvl-psm-mcp
```

### Online ansehen

Im [Glama-Eintrag](https://glama.ai/mcp/servers/danfernau/bvl-mcp) lassen sich Tools und Qualitätsbewertung ansehen; mit dem [MCP Inspector](https://glama.ai/mcp/inspector) kann man MCP-Server online testen.

## Tools

| Tool | Zweck |
| --- | --- |
| `search_mittel` | Mittel nach Name, Wirkstoff, Kultur, Schadorganismus, Wirkungsbereich, Status |
| `get_mittel` | Stammdaten, Wirkstoffe, GHS, Auflagen, Packungen |
| `search_anwendungen` | „Was darf in Kultur X gegen Y?“ / „Wofür ist Z zugelassen?“ |
| `get_anwendung` | Aufwand, Zeitpunkt, Wartezeit, Auflagen im Volltext |
| `search_wirkstoffe` | Wirkstoffe inkl. EU-Status |
| `search_parallelimporte` | Gültige/abgelaufene Parallelimporte |
| `search_zusatz_und_staerkungsmittel` | Zusatzstoffe, Pflanzenstärkungsmittel |
| `search_kodes` | Kultur-, Schadorganismus-, Auflagenkodes |
| `query_tabelle` | Rohzugriff auf alle 41 API-Tabellen |
| `get_datenstand` | Datenstand, Tabellenübersicht |

## Funktionsweise

- **Lokaler Spiegel:** Fachfragen brauchen Joins über viele Endpunkte, die API kann keine. Daher lädt der Server alle Tabellen (~570k Zeilen, ~15 s, ~45 MB) nach SQLite. Das BVL [empfiehlt](https://www.bvl.bund.de/infopsm) Datenvorhaltung ausdrücklich.
- **Aktualität:** Beim Start und alle 6 h wird `/stand` geprüft, neu geladen nur bei neuem Stand (monatlich). Ist die API weg, gilt der letzte Stand plus `warnung` in der Antwort.
- **Hierarchie:** Zulassung für „Getreide“ gilt für Winterweizen; `ausgenommen` schlägt immer durch. Treffer, die nur Teile der gesuchten Gruppe abdecken, werden getrennt gezählt (`nur_teilgruppen`).
- **Datum:** API liefert Mitternacht Berlin als UTC; der Server gibt deutsche Kalendertage aus.

Cache: `~/.cache/bvl-psm-mcp`, änderbar per `BVL_CACHE_DIR`.

## Entwicklung

```sh
git clone https://github.com/danfernau/bvl-mcp.git && cd bvl-mcp
pnpm install && pnpm build
pnpm test             # offline
pnpm test:live        # gegen echte BVL-Daten
pnpm typecheck
pnpm generate:schema  # src/schema.ts aus der OpenAPI-Spec neu erzeugen
node scripts/call.mjs search_anwendungen '{"kultur":"Apfel","schadorganismus":"Blattläuse"}'
```

## Hinweise

- Bei Veröffentlichung der Daten ist die Quelle anzugeben (Feld `quelle` in jeder Antwort).
- Maßgeblich sind Gebrauchsanleitung und BVL-Bekanntmachungen. Notfallzulassungen und kurzfristige Widerrufe können in den Monatsdaten fehlen.

## Mitmachen

[CONTRIBUTING](CONTRIBUTING.md) · [Sicherheit](SECURITY.md) · [Changelog](CHANGELOG.md)

## Autor

[Daniel Fernau](https://github.com/danfernau)

## Lizenz

Code: [MIT](LICENSE), © 2026 Daniel Fernau.

Die Daten fallen nicht unter die MIT-Lizenz. Für sie gelten die [Nutzungsbedingungen für die PSM-API](https://www.bvl.bund.de/SharedDocs/Downloads/04_Pflanzenschutzmittel/PSM_API_Nutzungsbedingungen.pdf?__blob=publicationFile&v=2) (Version 1.0, Stand 21.03.2024): Nutzung kommerziell und nichtkommerziell unentgeltlich möglich. Wer Daten für Dritte veröffentlicht, gibt gut sichtbar an:

> Quellenangabe: BUNDESAMT FÜR VERBRAUCHERSCHUTZ UND LEBENSMITTELSICHERHEIT (BVL) [Jahresangabe]: [https://psm-api.bvl.bund.de/], [Stand].

Die Tabellenbeschreibungen in `src/schema.ts` stammen aus der OpenAPI-Spec des BVL.
