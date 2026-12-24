# Mitmachen

Issues und Pull Requests sind willkommen.

```sh
pnpm install
pnpm typecheck && pnpm test && pnpm build
pnpm test:live   # optional, lädt echte BVL-Daten
```

- `src/schema.ts` wird generiert (`pnpm generate:schema`), nicht von Hand ändern.
- Verhaltensänderungen bitte mit Test.
- Fachliche Fehler: Tool, Eingabe, erwartetes Ergebnis und Datenstand angeben.
