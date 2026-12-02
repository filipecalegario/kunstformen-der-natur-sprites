// Gera folhas de sprites (laço perfeito) de todos os exemplares em sprites/.
// Uso: npm run serve (em outro terminal) && node tools/bake_sprites.mjs [prefixo]
//   variáveis: FRAMES (48), CELL (160), FORMAT (webp|png), QUALITY (0.85)
import { chromium } from 'playwright';
import fs from 'fs';
import path from 'path';

const prefix = process.argv[2] || '';
const FRAMES = +(process.env.FRAMES || 48), CELL = +(process.env.CELL || 160);
const FORMAT = process.env.FORMAT || 'webp';
const QUALITY = +(process.env.QUALITY || 0.85);
const url = process.env.KDN_URL || 'http://localhost:8765/';
const b = await chromium.launch({ channel: 'chrome', args: ['--enable-gpu', '--ignore-gpu-blocklist'] });
const p = await b.newPage({ viewport: { width: 640, height: 480 } });
await p.goto(url + '#exemplar/');
await p.waitForFunction(() => window.KDN);
const ids = (await p.evaluate(() => KDN.man.specimens.map((s) => s.id))).filter((i) => i.startsWith(prefix));
const index = [];
for (const id of ids) {
  const r = await p.evaluate(([id, f, c, fmt, q]) => KDN.sheet(id, f, c, fmt, q), [id, FRAMES, CELL, `image/${FORMAT}`, QUALITY]);
  const grp = id.split('-')[0];
  const dir = path.join('sprites', grp);
  fs.mkdirSync(dir, { recursive: true });
  const file = `${id}.${FORMAT}`;
  fs.writeFileSync(path.join(dir, file), Buffer.from(r.png.split(',')[1], 'base64'));
  r.meta.image = `${grp}/${file}`;
  fs.writeFileSync(path.join(dir, `${id}.json`), JSON.stringify(r.meta, null, 2));
  index.push(r.meta);
  process.stdout.write('.');
}
if (!prefix) fs.writeFileSync('sprites/index.json', JSON.stringify(index, null, 1));
console.log(`\n${ids.length} folhas em sprites/ (${FRAMES} quadros de ${CELL}px, ${FORMAT}).`);
await b.close();
