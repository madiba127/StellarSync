import path from 'node:path';
import { DEFAULT_PORT } from '../main/telemetry';
import { startFakeGame } from './fake-game';

// Usage: npm run fake-game [-- --port 2942 --passphrase demo]
const arg = (name: string, dflt: string) => {
  const i = process.argv.indexOf(`--${name}`);
  return i > 0 ? process.argv[i + 1] : dflt;
};

const protoDir = path.resolve(__dirname, '../../../proto');
const port = Number(arg('port', String(DEFAULT_PORT)));
const passphrase = arg('passphrase', 'demo');

startFakeGame({ protoDir, port, passphrase }).then((g) => {
  console.log(`Fake game telemetry on 127.0.0.1:${g.port}, passphrase "${passphrase}". Ctrl+C to stop.`);
});
