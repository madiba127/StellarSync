import fs from 'node:fs';
import path from 'node:path';
import type { ShipArt } from '../shared/bridge';
import { decodeCtm, encodePng, renderTopDown } from './ctm';

const RSI = 'https://robertsspaceindustries.com';
const LIST_TTL_MS = 7 * 24 * 3600 * 1000;

export interface RsiShip { name: string; url: string; ctm: string | null }

const QUERY = `query GetShips($query: SearchQuery!) { store(name: "pledge", browse: true) { search(query: $query) { count resources { ... on RSIShip { name url media { ctm } } } } } }`;

/** Every ship on RSI's pledge store with the URL of its holo-viewer model. */
export async function fetchRsiShips(fetchFn: typeof fetch = fetch): Promise<RsiShip[]> {
  const out = new Map<string, RsiShip>();
  for (let page = 1; page <= 30; page++) {
    const res = await fetchFn(`${RSI}/graphql`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify([{ operationName: 'GetShips', query: QUERY, variables: { query: { limit: 50, page, ships: { all: true } } } }]),
    });
    if (!res.ok) throw new Error(`RSI ship list: HTTP ${res.status}`);
    const json = (await res.json()) as { data?: { store?: { search?: { resources?: { name: string; url: string; media?: { ctm?: string } }[] } } }; errors?: { message: string }[] }[];
    const err = json[0]?.errors?.[0];
    if (err) throw new Error(`RSI ship list: ${err.message}`);
    const rows = json[0]?.data?.store?.search?.resources ?? [];
    if (!rows.length) break;
    const before = out.size;
    for (const r of rows) out.set(r.url, { name: r.name, url: r.url, ctm: r.media?.ctm ? absolute(r.media.ctm) : null });
    if (out.size === before) break;
  }
  return [...out.values()].sort((a, b) => a.name.localeCompare(b.name));
}

const absolute = (u: string) => (u.startsWith('http') ? u : `${RSI}${u.startsWith('/') ? '' : '/'}${u}`);

const norm = (s: string) => s.toLowerCase().normalize('NFKD').replace(/[^a-z0-9]+/g, ' ').trim();

/**
 * Guess which RSI ship a telemetry vehicle is, from its display name and class name.
 * The game's class names (e.g. "AEGS_Gladius") and RSI's store names differ, so this picks the RSI name
 * whose words all appear in the vehicle's name, preferring the longest. The designer lets players correct it.
 */
export function matchShip(ships: RsiShip[], vehicleName: string, className: string): RsiShip | null {
  const hay = ` ${norm(`${vehicleName} ${className.replace(/_/g, ' ')}`)} `;
  let best: RsiShip | null = null;
  let bestLen = 0;
  for (const s of ships) {
    if (!s.ctm) continue;
    const n = norm(s.name);
    if (!n) continue;
    const words = n.split(' ');
    if (words.every((w) => hay.includes(` ${w} `)) && n.length > bestLen) {
      best = s;
      bestLen = n.length;
    }
  }
  return best;
}

export interface ShipArtStore {
  art(className: string, vehicleName: string, links: Record<string, string>, playerImages: Record<string, string>, useRsi: boolean): Promise<ShipArt>;
  ships(): Promise<RsiShip[]>;
}

/** Caches RSI renders in cacheDir/ships/<class>.png and the ship list in cacheDir/rsi-ships.json. */
export function createShipArtStore(cacheDir: string, vendorDir: string, fetchFn: typeof fetch = fetch): ShipArtStore {
  const shipsDir = path.join(cacheDir, 'ships');
  fs.mkdirSync(shipsDir, { recursive: true });
  const listFile = path.join(cacheDir, 'rsi-ships.json');
  let listPromise: Promise<RsiShip[]> | null = null;
  const pending = new Map<string, Promise<ShipArt>>();

  const ships = (): Promise<RsiShip[]> => {
    if (!listPromise) {
      listPromise = (async () => {
        try {
          const st = fs.statSync(listFile);
          if (Date.now() - st.mtimeMs < LIST_TTL_MS) return JSON.parse(fs.readFileSync(listFile, 'utf8')) as RsiShip[];
        } catch { /* no cache yet */ }
        try {
          const list = await fetchRsiShips(fetchFn);
          fs.writeFileSync(listFile, JSON.stringify(list));
          return list;
        } catch (e) {
          listPromise = null;
          if (fs.existsSync(listFile)) return JSON.parse(fs.readFileSync(listFile, 'utf8')) as RsiShip[];
          throw e;
        }
      })();
    }
    return listPromise;
  };

  const safe = (c: string) => c.replace(/[^A-Za-z0-9_-]/g, '_').slice(0, 80) || 'ship';
  const dataUrl = (file: string) => `data:image/png;base64,${fs.readFileSync(file).toString('base64')}`;
  const mime = (file: string) => {
    const ext = path.extname(file).toLowerCase();
    return ext === '.png' ? 'image/png' : ext === '.webp' ? 'image/webp' : ext === '.svg' ? 'image/svg+xml' : 'image/jpeg';
  };

  async function art(className: string, vehicleName: string, links: Record<string, string>, playerImages: Record<string, string>, useRsi: boolean): Promise<ShipArt> {
    const own = playerImages[className];
    if (own && fs.existsSync(own)) {
      return { className, source: 'player', url: `data:${mime(own)};base64,${fs.readFileSync(own).toString('base64')}` };
    }
    if (!useRsi) return { className, source: 'none', url: null, note: 'RSI holograms are turned off' };
    const link = links[className] ?? '';
    const file = path.join(shipsDir, `${safe(className)}${link ? `__${safe(link)}` : ''}.png`);
    if (fs.existsSync(file)) return { className, source: 'rsi', url: dataUrl(file) };
    const key = file;
    if (!pending.has(key)) {
      pending.set(key, (async (): Promise<ShipArt> => {
        try {
          const list = await ships();
          const ship = link ? list.find((s) => s.url === link) ?? null : matchShip(list, vehicleName, className);
          if (!ship?.ctm) return { className, source: 'none', url: null, note: `No RSI model found for "${vehicleName || className}". Pick the ship in the designer.` };
          const res = await fetchFn(ship.ctm);
          if (!res.ok) throw new Error(`HTTP ${res.status}`);
          const mesh = decodeCtm(new Uint8Array(await res.arrayBuffer()), vendorDir);
          const img = renderTopDown(mesh, 512);
          fs.writeFileSync(file, encodePng(img.width, img.height, img.rgba));
          return { className, source: 'rsi', url: dataUrl(file), note: ship.name };
        } catch (e) {
          return { className, source: 'none', url: null, note: `Could not get the RSI model: ${(e as Error).message}` };
        } finally {
          pending.delete(key);
        }
      })());
    }
    return pending.get(key)!;
  }

  return { art, ships };
}
