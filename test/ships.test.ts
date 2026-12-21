import { describe, expect, it } from 'vitest';
import { matchShip, type RsiShip } from '../src/main/ships';

const S = (name: string): RsiShip => ({ name, url: `/pledge/ships/x/${name.replace(/ /g, '-')}`, ctm: 'https://example.invalid/x.ctm' });
const ships = [S('Gladius'), S('Gladius Valiant'), S('Aurora Mk I MR'), S('Aurora Mk I ES'), S('Cutlass Black'), S('Cutlass Red'), S('Constellation Andromeda')];

describe('matchShip', () => {
  it('matches the telemetry display name to the RSI store name', () => {
    expect(matchShip(ships, 'Aegis Gladius', 'AEGS_Gladius')?.name).toBe('Gladius');
    expect(matchShip(ships, 'RSI Aurora Mk I MR', 'RSI_Aurora_MR')?.name).toBe('Aurora Mk I MR');
    expect(matchShip(ships, 'Drake Cutlass Black', 'DRAK_Cutlass_Black')?.name).toBe('Cutlass Black');
  });
  it('prefers the longest full match', () => {
    expect(matchShip(ships, 'Aegis Gladius Valiant', 'AEGS_Gladius_Valiant')?.name).toBe('Gladius Valiant');
  });
  it('returns null when nothing matches', () => {
    expect(matchShip(ships, 'Mystery Hauler', 'XXX_Hauler')).toBeNull();
  });
});
