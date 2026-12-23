import fs from 'node:fs';
import path from 'node:path';

const TAIL = '[Team_CoreGameplayFeatures][Missions][Comms]';
const NONE = '00000000-0000-0000-0000-000000000000';
const PARTS = ['Demo Legs Desert', 'Demo "Icebox" LMG', 'Demo Helmet', 'Demo Core Smolder'];

/** Writes a Game.log like the game does, for the demo: every 30 s a contract is accepted, done and pays out. */
export function startFakeLog(folder: string): void {
  const file = path.join(folder, 'Game.log');
  let n = 0, round = 0;
  const line = (s: string) => fs.appendFileSync(file, `<${new Date().toISOString()}> ${s}\r\n`);
  const note = (text: string, mission = NONE) => {
    const t = `"${text}: " [${++n}]`;
    line(`[Notice] <SHUDEvent_OnNotification> Added notification ${t} to queue. New queue size: 1, MissionId: [${mission}], ObjectiveId: [] ${TAIL}`);
    line(`   ${t}`);
    line(`[Notice] <UpdateNotificationItem> Notification ${t}, Action: Next ${TAIL}`);
  };
  fs.writeFileSync(file, '');
  line('Log started (demo)');
  const contract = () => {
    const id = `00000000-0000-0000-0000-${String(++round).padStart(12, '0')}`;
    const name = `Demo cargo run ${round}`;
    note(`Contract Accepted:  ${name}`, id);
    note('New Objective: Deliver cargo to the drop-off', id);
    setTimeout(() => {
      line(`[Notice] <EndMission> Ending mission for player. MissionId[${id}] Player[Demo] PlayerId[1] CompletionType[Complete] Reason[Mission Ended] [Team_MissionFeatures][Missions]`);
      note(`Contract Complete: ${name}`, id);
      note(`Received Blueprint: ${PARTS[round % PARTS.length]}`);
      if (round % 3 === 0) note('Fined 20000 UEC');
    }, 14_000).unref();
  };
  contract();
  setInterval(contract, 30_000).unref();
}
