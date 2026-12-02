// Controle de qualidade: mede, para cada exemplar, a fração de pixels cobertos
// por triângulos invertidos (dobras da malha) ao longo do laço.
// Uso: npm run serve (em outro terminal) && node tools/qa_folds.mjs [prefixo]
import { chromium } from 'playwright';
import fs from 'fs';

const prefix = process.argv[2] || '';
const url = process.env.KDN_URL || 'http://localhost:8765/';
const b = await chromium.launch({ channel: 'chrome', args: ['--enable-gpu', '--ignore-gpu-blocklist'] });
const p = await b.newPage({ viewport: { width: 640, height: 480 } });
await p.goto(url + '#exemplar/');
await p.waitForFunction(() => window.KDN);
const ids = await p.evaluate(() => KDN.man.specimens.map((s) => s.id));
const out = [];
for (const id of ids.filter((i) => i.startsWith(prefix))) {
  const r = await p.evaluate((id) => KDN.folds(id, 24, 192), id);
  out.push(r);
  if (r.worst > 0.002) console.log(`${id}  pior ${(r.worst * 100).toFixed(2)}% (quadro ${r.worstFrame})`);
}
out.sort((a, c) => c.worst - a.worst);
fs.mkdirSync('tools/reports', { recursive: true });
fs.writeFileSync('tools/reports/folds.json', JSON.stringify(out, null, 1));
const bad = out.filter((r) => r.worst > 0.002).length;
console.log(`${out.length} exemplares; ${bad} com dobras acima de 0,2% da área em algum quadro.`);
await b.close();
