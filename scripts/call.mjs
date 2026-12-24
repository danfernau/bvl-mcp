// Ruft ein Tool über stdio auf: node scripts/call.mjs <tool> '<json>'
import { Client } from '@modelcontextprotocol/client';
import { StdioClientTransport } from '@modelcontextprotocol/client/stdio';
import { fileURLToPath } from 'node:url';

const [tool, args = '{}'] = process.argv.slice(2);
const client = new Client({ name: 'call', version: '1.0.0' });
await client.connect(
  new StdioClientTransport({
    command: process.execPath,
    args: [fileURLToPath(new URL('../dist/index.js', import.meta.url))],
    env: process.env,
    stderr: 'ignore',
  }),
);
if (tool) {
  const r = await client.callTool({ name: tool, arguments: JSON.parse(args) });
  const text = r.content[0].text;
  console.log(r.isError ? `FEHLER: ${text}` : JSON.stringify(JSON.parse(text), null, 1));
} else {
  for (const t of (await client.listTools()).tools) console.log(`${t.name}: ${t.description}`);
}
await client.close();
