// Bundles the plugin into one file: Stream Deck runs it with its own Node.js, without node_modules.
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';

const at = (p) => fileURLToPath(new URL(p, import.meta.url));
const out = at('./io.github.madiba127.stellarsync.sdPlugin/bin');
await build({
  entryPoints: [at('./src/plugin.ts')],
  outfile: `${out}/plugin.js`,
  bundle: true, platform: 'node', format: 'esm', target: 'node24', minify: true, legalComments: 'eof',
  // ws is CommonJS and calls require for Node's own modules
  banner: { js: "import { createRequire } from 'node:module'; const require = createRequire(import.meta.url);" },
});
writeFileSync(`${out}/package.json`, '{ "type": "module" }\n');

// The bundle contains these packages, and their MIT licences ask for the notice to travel with it.
const licences = ['@elgato/streamdeck', '@elgato/utils', '@streamdeck/core', 'ws'].map((p) => {
  const f = at(`../node_modules/${p}/LICENSE`);
  if (!existsSync(f)) throw new Error(`No licence file for ${p}`);
  return `${p}\n\n${readFileSync(f, 'utf8').trim()}\n`;
});
writeFileSync(`${out}/THIRD-PARTY-LICENCES.txt`, licences.join('\n----------\n\n'));
