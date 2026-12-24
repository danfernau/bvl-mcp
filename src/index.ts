#!/usr/bin/env node
import { serveStdio } from '@modelcontextprotocol/server/stdio';
import { BvlApi } from './api.ts';
import { erstelleServer } from './server.ts';
import { PsmStore } from './store.ts';

// stdout gehört dem MCP-Protokoll – Meldungen nur auf stderr.
const store = new PsmStore({ api: new BvlApi() });
serveStdio(() => erstelleServer(store));

// Daten schon beim Start laden, damit der erste Aufruf nicht darauf warten muss.
store.bestand().then(
  ({ stand, warnung }) => console.error(`bvl-psm-mcp: Datenstand ${stand}${warnung ? ` – ${warnung}` : ''}`),
  (e: unknown) => console.error(`bvl-psm-mcp: ${e instanceof Error ? e.message : e}`),
);
