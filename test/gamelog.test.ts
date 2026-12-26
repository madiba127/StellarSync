import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { GameLogWatcher, defaultGameFolder, findGameLog } from '../src/main/gamelog';
import { WalletFile } from '../src/main/wallet';
import { BLOCKS } from '../src/shared/blocks';
import { GameLogParser, LOG_TABS, WalletWatch, logModel, logTap, mergeEntries, type LogEntry, type LogState } from '../src/shared/gamelog';

const NONE = '00000000-0000-0000-0000-000000000000';
const M1 = '11111111-1111-1111-1111-111111111111';
const M2 = '22222222-2222-2222-2222-222222222222';
const T = (s: number) => new Date(Date.UTC(2026, 11, 23, 7, 0, s)).toISOString();
const TAIL = '[Team_CoreGameplayFeatures][Missions][Comms]';

/** The lines the game writes for one notification: the event, an echo of the queue, and three item updates. */
function note(s: number, text: string, mission = NONE, n = 4): string {
  const t = T(s);
  const body = text.replace(/\n/g, `\r\n<${t}> `);
  return [
    `<${t}> [Notice] <SHUDEvent_OnNotification> Added notification "${body}" [${n}] to queue. New queue size: 1, MissionId: [${mission}], ObjectiveId: [] ${TAIL}`,
    `<${t}>    "${body}" [${n}]`,
    ...['Next', 'StartFade', 'Remove'].map((a) => `<${t}> [Notice] <UpdateNotificationItem> Notification "${body}" [${n}], Action: ${a} ${TAIL}`),
  ].join('\r\n') + '\r\n';
}
const ended = (s: number, mission: string, type = 'Complete') =>
  `<${T(s)}> [Notice] <EndMission> Ending mission for player. MissionId[${mission}] Player[Demo_Pilot] PlayerId[1] CompletionType[${type}] Reason[Mission Ended] [Team_MissionFeatures][Missions]\r\n`;

function parse(text: string): LogEntry[] {
  const p = new GameLogParser();
  for (const line of text.split(/\r?\n/)) p.line(line);
  return p.entries;
}
const brief = (l: LogEntry[]) => l.map((e) => [e.kind, e.text, e.note].filter(Boolean));

describe('reading the game log', () => {
  it('counts a notification once although the game repeats its text', () => {
    expect(brief(parse(note(1, 'Contract Accepted:  Cargo: Small Run: ', M1)))).toEqual([['accepted', 'Cargo: Small Run']]);
  });
  it('uses the time in the log', () => {
    expect(parse(note(5, 'Contract Accepted:  Cargo: ', M1))[0].at).toBe(Date.UTC(2026, 11, 23, 7, 0, 5));
  });
  it('keeps quotes inside a blueprint name', () => {
    expect(brief(parse(note(1, 'Received Blueprint: Fresnel "Icebox" Energy LMG: ')))).toEqual([['blueprint', 'Fresnel "Icebox" Energy LMG']]);
  });
  it('counts a completed contract once when the game logs both the end and the notification', () => {
    const l = parse(note(1, 'Contract Accepted:  Cargo: ', M1) + ended(9, M1) + note(9, 'Contract Complete: Cargo: ', M1));
    expect(brief(l)).toEqual([['accepted', 'Cargo'], ['complete', 'Cargo']]);
  });
  it('sees a completed contract whose notification never says "Contract Complete"', () => {
    const l = parse(note(1, 'Contract Accepted:  Cease and Desist - (A Target): ', M1) + ended(9, M1) + note(9, 'Cease and Desist - (A Target): ', M1));
    expect(brief(l)).toEqual([['accepted', 'Cease and Desist - (A Target)'], ['complete', 'Cease and Desist - (A Target)']]);
  });
  it('takes the name from the completion when it missed the start', () => {
    expect(brief(parse(ended(9, M1) + note(9, 'Contract Complete: Cargo: ', M1)))).toEqual([['complete', 'Cargo']]);
  });
  it('does not call an abandoned contract complete', () => {
    const l = parse(note(1, 'Contract Accepted:  Cargo: ', M2) + ended(9, M2, 'Abandon'));
    expect(brief(l)).toEqual([['accepted', 'Cargo'], ['ended', 'Cargo', 'Abandoned']]);
  });
  it('reads notifications that run over several lines', () => {
    const l = parse(note(1, 'Orison Relief Rewards - Tier 1\nYou have been awarded: S-38 "SecondWind" Pistol: ')
      + note(2, "Relief Rewards - Tier 6\nYou've been awarded: Heavy Armor: ") + note(3, 'Objective Complete: Go to Campsite\n: ', M1));
    expect(brief(l)).toEqual([
      ['item', 'S-38 "SecondWind" Pistol', 'Orison Relief Rewards - Tier 1'], ['item', 'Heavy Armor', 'Relief Rewards - Tier 6'],
      ['objective', 'Go to Campsite', 'Done'],
    ]);
  });
  it('reads objectives, fines and crime, without markup', () => {
    const l = parse(note(1, 'New Objective: Await the <EM2>RSI Mantis</EM2>: ', M1) + note(2, 'Objective Withdrawn: Go There: ', M1)
      + note(3, 'Fined 20000 UEC: ') + note(4, 'CrimeStat Rating Increased: '));
    expect(brief(l)).toEqual([['objective', 'Await the RSI Mantis', 'New'], ['objective', 'Go There', 'Withdrawn'], ['law', 'Fined 20,000 UEC'], ['law', 'CrimeStat Rating Increased']]);
  });
  it('ignores the rest', () => {
    expect(parse(note(1, 'Entered Monitored Space: ') + note(2, 'New Member Joined\nsomeone has joined the group.: ') + 'junk\r\n\r\n')).toEqual([]);
  });
});

describe('aUEC from the wallet balance', () => {
  it('records every rise and fall, with the new balance, from the first balance it sees', () => {
    const w = new WalletWatch();
    expect([w.update(1000, 1), w.update(1000, 2), w.update(1500, 3), w.update(200, 4)].map((e) => e && [e.at, e.amount, e.balance]))
      .toEqual([null, null, [3, 500, 1500], [4, -1300, 200]]);
  });
  it('does not take a loading screen (0 or no balance) for money spent and earned back', () => {
    const w = new WalletWatch();
    w.update(1000, 1); w.update(0, 2); w.update(undefined, 3);
    expect(w.update(1000, 4)).toBeNull();
  });
  it('starts again after a reset or for another player', () => {
    const w = new WalletWatch();
    w.update(1000, 1, 'a');
    expect(w.update(9000, 2, 'b')).toBeNull();
    w.reset();
    expect(w.update(99000, 3, 'b')).toBeNull();
  });
  it('writes changes to a file a spreadsheet can open, and reads them back', () => {
    const f = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'wallet-')), 'sub', 'wallet-log.csv');
    const file = new WalletFile(f);
    expect(file.load(0)).toEqual([]);
    const w = new WalletWatch();
    w.update(1000, 1000);
    file.add(w.update(1500, 2000)!); file.add(w.update(1200, 3000)!);
    expect(fs.readFileSync(f, 'utf8')).toBe('time,change,balance\n1970-01-01T00:00:02.000Z,500,1500\n1970-01-01T00:00:03.000Z,-300,1200\n');
    fs.appendFileSync(f, 'half a li');
    expect(new WalletFile(f).load(2500).map((e) => [e.at, e.kind, e.amount, e.balance])).toEqual([[3000, 'money', -300, 1200]]);
    fs.rmSync(path.dirname(path.dirname(f)), { recursive: true });
  });
});

describe('watching the file', () => {
  const dirs: string[] = [];
  const watchers: GameLogWatcher[] = [];
  const tmp = () => { const d = fs.mkdtempSync(path.join(os.tmpdir(), 'gamelog-')); dirs.push(d); return d; };
  const watch = (folder: string) => { const w = new GameLogWatcher(10); watchers.push(w); w.start(folder); return w; };
  const until = async (ok: () => boolean) => { for (let i = 0; i < 200 && !ok(); i++) await new Promise((r) => setTimeout(r, 10)); expect(ok()).toBe(true); };
  afterEach(() => { for (const w of watchers.splice(0)) w.stop(); for (const d of dirs.splice(0)) fs.rmSync(d, { recursive: true, force: true }); });

  it('finds Game.log from the LIVE folder, the folder above it, or the file itself', () => {
    const root = tmp(), live = path.join(root, 'LIVE'), file = path.join(live, 'Game.log');
    fs.mkdirSync(live);
    expect(findGameLog(live)).toBeNull();
    fs.writeFileSync(file, '');
    for (const p of [live, root, file, `"${live}"`, ` ${live} `]) expect(findGameLog(p), p).toBe(file);
    expect(findGameLog('')).toBeNull();
  });
  it('finds Game.log from a Wine prefix', () => {
    const prefix = tmp(), live = path.join(prefix, 'drive_c/Program Files/Roberts Space Industries/StarCitizen/LIVE');
    fs.mkdirSync(live, { recursive: true });
    fs.writeFileSync(path.join(live, 'Game.log'), '');
    expect(findGameLog(prefix)).toBe(path.join(live, 'Game.log'));
  });
  it('starts with the Windows folder, or on Linux the LUG Helper folder and else its default', () => {
    const home = tmp(), conf = path.join(home, '.config/starcitizen-lug');
    expect(defaultGameFolder('win32', home)).toBe('C:\\Program Files\\Roberts Space Industries\\StarCitizen\\LIVE');
    const usual = path.join(home, 'Games/star-citizen/drive_c/Program Files/Roberts Space Industries/StarCitizen/LIVE');
    expect(defaultGameFolder('linux', home, path.join(home, '.config'))).toBe(usual);
    fs.mkdirSync(conf, { recursive: true });
    fs.writeFileSync(path.join(conf, 'gamedir.conf'), '/mnt/games/sc/StarCitizen\n');
    expect(defaultGameFolder('linux', home, path.join(home, '.config'))).toBe('/mnt/games/sc/StarCitizen/LIVE');
  });
  it('reads what is already there, then follows new lines, even when a line arrives in two halves', async () => {
    const d = tmp(), f = path.join(d, 'Game.log');
    fs.writeFileSync(f, note(1, 'Contract Accepted:  Première: ', M1));
    const w = watch(d);
    await until(() => w.entries.length === 1);
    expect(w.entries[0].text).toBe('Première');
    const more = Buffer.from(note(2, 'Received Blueprint: Café: '));
    const cut = more.indexOf('é') + 1; // inside the two bytes of é
    fs.appendFileSync(f, more.subarray(0, cut));
    await new Promise((r) => setTimeout(r, 60));
    expect(w.entries).toHaveLength(1);
    fs.appendFileSync(f, more.subarray(cut));
    await until(() => w.entries.length === 2);
    expect(w.entries[1].text).toBe('Café');
  });
  it('starts over when the game starts a new log, even one that is longer', async () => {
    const d = tmp(), f = path.join(d, 'Game.log');
    fs.writeFileSync(f, `<${T(0)}> first\r\n` + note(1, 'Contract Accepted:  Old: ', M1));
    const w = watch(d);
    let sessions = 0;
    w.on('session', () => sessions++);
    await until(() => w.entries.length === 1);
    expect(sessions).toBe(0);
    expect(w.startedAt).toBe(Date.UTC(2026, 11, 23, 7, 0, 0));
    fs.writeFileSync(f, `<${T(30)}> second\r\n` + note(31, 'Contract Accepted:  New: ', M2) + note(32, 'Received Blueprint: Legs: '));
    await until(() => w.entries.some((e) => e.text === 'Legs'));
    expect(w.entries.map((e) => e.text)).toEqual(['New', 'Legs']);
    expect(sessions).toBe(1);
  });
  it('says when there is no log, and picks it up when it appears', async () => {
    const d = tmp();
    const w = watch(d);
    await until(() => w.status === 'missing');
    fs.writeFileSync(path.join(d, 'Game.log'), note(1, 'Received Blueprint: Legs: '));
    await until(() => w.status === 'watching' && w.entries.length === 1);
  });
});

describe('the log block', () => {
  const at = Date.UTC(2026, 11, 23, 7);
  const entries: LogEntry[] = [
    { at, kind: 'accepted', text: 'Cargo' }, { at: at + 60_000, kind: 'complete', text: 'Cargo' },
    { at: at + 61_000, kind: 'money', text: '+45,000 aUEC', amount: 45000 }, { at: at + 200_000, kind: 'money', text: '-500 aUEC', amount: -500 },
    { at: at + 201_000, kind: 'blueprint', text: 'Legs' },
  ];
  const log: LogState = { status: 'watching', entries };
  it('has a view per size that all render, with a tab for each kind', () => {
    const def = BLOCKS.find((b) => b.id === 'gamelog')!;
    expect(def.zones).toBe(true);
    const m = logModel(log, {}, undefined, 8);
    expect(m.log!.tabs.map((t) => t.id)).toEqual(LOG_TABS.map((t) => t.id));
    expect(Object.fromEntries(m.log!.tabs.map((t) => [t.id, t.count]))).toMatchObject({ all: 5, accepted: 1, complete: 1, money: 2, blueprint: 1, law: 0 });
  });
  it('shows newest first, and only the open tab', () => {
    expect(logModel(log, {}, undefined, 8).log!.rows[0].text).toBe('Legs');
    expect(logModel(log, {}, { tab: 'accepted', page: 0 }, 8).log!.rows.map((r) => r.text)).toEqual(['Cargo']);
  });
  it('totals money in and out on the aUEC tab, and names the contract that finished at the same moment', () => {
    const m = logModel(log, {}, { tab: 'money', page: 0 }, 8).log!;
    expect(m.total).toEqual({ up: '+45,000', down: '-500' });
    expect(m.rows.map((r) => r.tone)).toEqual(['bad', 'ok']);
    expect(m.rows.map((r) => r.note)).toEqual([undefined, 'Cargo']);
  });
  it('pages through a long list and stays inside it', () => {
    const p = (page: number) => logModel(log, {}, { tab: 'all', page }, 2).log!;
    expect(p(0)).toMatchObject({ from: 1, to: 2, of: 5, newer: false, older: true });
    expect(p(2)).toMatchObject({ from: 5, to: 5, of: 5, newer: true, older: false });
    expect(p(99)).toMatchObject({ from: 5, to: 5 });
  });
  it('steps back from a short last page', () => {
    const last = logModel(log, {}, { tab: 'all', page: 99 }, 2).log!;
    expect(last.page).toBe(2);
    expect(logTap(`log:newer:all:${last.page}`)).toEqual({ tab: 'all', page: 1 });
    expect(logTap('log:older:all:0')).toEqual({ tab: 'all', page: 1 });
    expect(logTap('log:tab:law')).toEqual({ tab: 'law', page: 0 });
    expect(logTap('v_lights')).toBeNull();
  });
  it('shows only the tabs the player picked, opening on the first', () => {
    const m = logModel(log, { tabs: ['blueprint', 'complete'] }, undefined, 8).log!;
    expect(m.tabs.map((t) => t.id)).toEqual(['complete', 'blueprint']);
    expect(m.tabs[0].active).toBe(true);
    expect(m.rows.map((r) => r.text)).toEqual(['Cargo']);
  });
  it('says why it is empty', () => {
    expect(logModel({ status: 'off', entries: [] }, {}, undefined, 8).log!.empty).toMatch(/off/i);
    expect(logModel({ status: 'missing', entries: [] }, {}, undefined, 8).log!.empty).toMatch(/folder/i);
    expect(logModel({ status: 'off', entries: [] }, {}, { tab: 'money', page: 0 }, 8).log!.empty).not.toMatch(/off/i);
  });
  it('merges log and wallet entries by time', () => {
    expect(mergeEntries([entries[0], entries[4]], [entries[2]]).map((e) => e.kind)).toEqual(['accepted', 'money', 'blueprint']);
  });
});
