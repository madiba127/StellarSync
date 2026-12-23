import fs from 'node:fs';
import path from 'node:path';
import { moneyEntry, type LogEntry } from '../shared/gamelog';

/** Every change of the aUEC balance, kept as a CSV file that also opens in a spreadsheet. */
export class WalletFile {
  constructor(readonly file: string) {}

  add(e: LogEntry): void {
    fs.mkdirSync(path.dirname(this.file), { recursive: true });
    const head = fs.existsSync(this.file) ? '' : 'time,change,balance\n';
    fs.appendFileSync(this.file, `${head}${new Date(e.at).toISOString()},${e.amount},${e.balance}\n`);
  }

  /** Changes since a time (unix ms), oldest first. */
  load(since: number): LogEntry[] {
    let text = '';
    try { text = fs.readFileSync(this.file, 'utf8'); } catch { return []; }
    const out: LogEntry[] = [];
    for (const line of text.split(/\r?\n/)) {
      const m = /^([^,]+),(-?\d+),(\d+)$/.exec(line);
      const at = m ? Date.parse(m[1]) : NaN;
      if (m && at >= since) out.push(moneyEntry(at, Number(m[2]), Number(m[3])));
    }
    return out;
  }
}
