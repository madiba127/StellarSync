import { EventEmitter } from 'node:events';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { StringDecoder } from 'node:string_decoder';
import { GameLogParser, type LogEntry } from '../shared/gamelog';
import { DEFAULT_SETTINGS } from '../shared/settings';

const CHUNK = 1 << 20;
const HEAD = 200;

/** Where the game sits inside a Wine prefix, the folder that stands in for a Windows PC on Linux. */
const IN_PREFIX = 'drive_c/Program Files/Roberts Space Industries/StarCitizen';

/** The game folder to start with. On Linux: where the LUG Helper says the game is, else where it installs by default. */
export function defaultGameFolder(platform = process.platform, home = os.homedir(), config = process.env.XDG_CONFIG_HOME || path.join(home, '.config')): string {
  if (platform !== 'linux') return DEFAULT_SETTINGS.gameFolder;
  try {
    const game = fs.readFileSync(path.join(config, 'starcitizen-lug', 'gamedir.conf'), 'utf8').trim();
    if (path.isAbsolute(game)) return path.join(game, 'LIVE');
  } catch { /* the helper is not used here */ }
  return path.join(home, 'Games/star-citizen', IN_PREFIX, 'LIVE');
}

/** Game.log for a folder the player gave: the LIVE folder, the folder above it, a Wine prefix, or the file itself. */
export function findGameLog(picked: string): string | null {
  const p = picked.trim().replace(/^"+|"+$/g, '').replace(/^~(?=\/)/, os.homedir());
  if (!p) return null;
  const isFile = (f: string) => { try { return fs.statSync(f).isFile(); } catch { return false; } };
  if (/\.log$/i.test(p) && isFile(p)) return p;
  return [path.join(p, 'Game.log'), path.join(p, 'LIVE', 'Game.log'), path.join(p, IN_PREFIX, 'LIVE', 'Game.log')].find(isFile) ?? null;
}

/**
 * Follows Game.log while the game writes it. It checks the file once a second instead of using file events, which Windows
 * does not send reliably while another program keeps the file open. The file is only ever opened for reading, and shared.
 *
 * Events: 'change' when entries or status changed, 'session' when the game has started a new log.
 */
export class GameLogWatcher extends EventEmitter {
  status: 'off' | 'missing' | 'watching' = 'off';
  private parser = new GameLogParser();
  private decoder = new StringDecoder('utf8');
  private file = '';
  private offset = 0;
  private mtime = 0;
  private rest = '';
  /** the first bytes of the log, which hold its start time: when they change, it is a new log */
  private head = Buffer.alloc(0);
  private timer: NodeJS.Timeout | undefined;
  private run = 0;

  constructor(private intervalMs = 1000) { super(); }

  get entries(): LogEntry[] { return this.parser.entries; }

  /** When the current log was started, or null before there is one. */
  get startedAt(): number | null {
    const t = Date.parse(/^<([^>]+)>/.exec(this.head.toString('latin1'))?.[1] ?? '');
    return Number.isNaN(t) ? null : t;
  }

  start(folder: string): void {
    this.stop();
    const run = this.run;
    this.setStatus('missing');
    const loop = async () => {
      await this.poll(folder, run);
      if (run === this.run) this.timer = setTimeout(() => void loop(), this.intervalMs);
    };
    void loop();
  }

  stop(): void {
    this.run++;
    clearTimeout(this.timer);
    this.file = '';
    this.fresh();
    this.setStatus('off');
  }

  private fresh(): void {
    this.parser = new GameLogParser();
    this.decoder = new StringDecoder('utf8');
    this.offset = 0;
    this.mtime = 0;
    this.rest = '';
    this.head = Buffer.alloc(0);
  }

  private setStatus(s: GameLogWatcher['status']): void {
    if (s === this.status) return;
    this.status = s;
    this.emit('change');
  }

  private async poll(folder: string, run: number): Promise<void> {
    const file = findGameLog(folder);
    if (!file) return this.setStatus('missing');
    if (file !== this.file) { this.file = file; this.fresh(); }
    let fd: fs.promises.FileHandle | undefined;
    try {
      const st = await fs.promises.stat(file);
      if (st.size === this.offset && st.mtimeMs === this.mtime) return this.setStatus('watching');
      fd = await fs.promises.open(file, 'r');
      const head = Buffer.alloc(HEAD);
      const got = head.subarray(0, (await fd.read(head, 0, HEAD, 0)).bytesRead);
      if (run !== this.run) return;
      const before = this.parser.revision;
      const isNew = st.size < this.offset || !got.subarray(0, this.head.length).equals(this.head);
      if (isNew) this.fresh();
      this.head = Buffer.from(got);
      const buf = Buffer.alloc(CHUNK);
      for (;;) {
        const { bytesRead } = await fd.read(buf, 0, CHUNK, this.offset);
        if (run !== this.run) return;
        if (!bytesRead) break;
        this.offset += bytesRead;
        const lines = (this.rest + this.decoder.write(buf.subarray(0, bytesRead))).split(/\r?\n/);
        this.rest = lines.pop()!;
        for (const l of lines) this.parser.line(l);
      }
      this.mtime = st.mtimeMs;
      if (isNew) this.emit('session');
      if (this.status === 'watching' && (isNew || this.parser.revision !== before)) this.emit('change');
      this.setStatus('watching');
    } catch {
      // locked or just replaced: try again next time
      if (run === this.run) this.setStatus('missing');
    } finally {
      await fd?.close();
    }
  }
}
