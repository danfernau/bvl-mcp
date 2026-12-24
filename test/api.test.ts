import { describe, expect, it } from 'vitest';
import { BvlApi } from '../src/api.ts';

type Antwort = { status?: number; items?: object[]; hasMore?: boolean };

function api(antworten: Antwort[]) {
  const urls: string[] = [];
  const f = (async (url: string) => {
    urls.push(url);
    const a = antworten.shift();
    if (!a) throw new TypeError('fetch failed');
    return new Response(JSON.stringify({ items: a.items ?? [], hasMore: a.hasMore ?? false }), { status: a.status ?? 200 });
  }) as typeof fetch;
  return { api: new BvlApi(f, 0), urls };
}
const z = (kodeliste: number) => ({ kodeliste, listenname: `L${kodeliste}` });

describe('BvlApi', () => {
  it('lädt alle Seiten', async () => {
    const { api: a, urls } = api([{ items: [z(1), z(2)], hasMore: true }, { items: [z(3)] }]);
    expect(await a.tabelle('kodeliste')).toHaveLength(3);
    expect(urls[1]).toContain('offset=2');
  });
  it('wiederholt bei 5xx, aber nicht bei 404', async () => {
    const ok = api([{ status: 503 }, { items: [z(1)] }]);
    expect(await ok.api.tabelle('kodeliste')).toHaveLength(1);
    const weg = api([{ status: 404 }, { items: [z(1)] }]);
    await expect(weg.api.tabelle('kodeliste')).rejects.toThrow('HTTP 404');
    expect(weg.urls).toHaveLength(1);
  });
  it('gibt nach drei Netzwerkfehlern auf', async () => {
    const { api: a, urls } = api([]);
    await expect(a.tabelle('kodeliste')).rejects.toThrow('nicht erreichbar');
    expect(urls).toHaveLength(3);
  });
  it('lädt neu, wenn sich Seiten überlappen', async () => {
    const { api: a } = api([{ items: [z(1), z(2)], hasMore: true }, { items: [z(2)] }, { items: [z(1), z(2)], hasMore: true }, { items: [z(3)] }]);
    expect(await a.tabelle('kodeliste')).toEqual([z(1), z(2), z(3)]);
  });
  it('erkennt Schemaänderungen', async () => {
    await expect(api([{ items: [{ kodeliste: 1 }] }]).api.tabelle('kodeliste')).rejects.toThrow('listenname');
  });
});
