// Pranchas vivas: os exemplares de um grupo dispostos como nas pranchas de
// Haeckel, sobre papel, cada um animado no lugar.
import { M3 } from './gl.js';
import { Rig } from './motion.js';

export const PER_PLATE = 12;

export function platesOf(man) {
  const out = [];
  const order = Object.keys(man.groups);
  for (const g of order) {
    const list = man.specimens.filter((s) => s.group === g);
    const pages = Math.ceil(list.length / PER_PLATE);
    for (let p = 0; p < pages; p++) {
      const chunk = list.slice(Math.floor((p * list.length) / pages), Math.floor(((p + 1) * list.length) / pages));
      out.push({ group: g, page: p, pages, specs: chunk });
    }
  }
  return out;
}

export class Plate {
  constructor(plate, cache) {
    this.plate = plate;
    // o maior no centro, os demais ao redor, como Haeckel compunha
    const specs = [...plate.specs].sort((a, b) => b.comps.reduce((s, c) => s + c.area, 0) - a.comps.reduce((s, c) => s + c.area, 0));
    this.items = specs.map((sp, i) => ({ sp, rig: new Rig(sp, 1000 + i), asset: cache.get(sp), tOff: i * 1.7 }));
  }

  layout(W, H, top, bottom) {
    const n = this.items.length;
    const aw = W * 0.9, ah = H - top - bottom;
    let best = null;
    for (let cols = 1; cols <= n; cols++) {
      const rows = Math.ceil(n / cols);
      const cell = Math.min(aw / cols, ah / rows);
      if (!best || cell > best.cell) best = { cols, rows, cell };
    }
    const { cols, rows, cell } = best;
    // ordem das células: do centro para fora
    const cells = [];
    for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) cells.push([c, r]);
    const cx = (cols - 1) / 2, cy = (rows - 1) / 2;
    cells.sort((p, q) => Math.hypot(p[0] - cx, (p[1] - cy) * 1.1) - Math.hypot(q[0] - cx, (q[1] - cy) * 1.1));
    const x0 = (W - cols * cell) / 2, y0 = top + (ah - rows * cell) / 2;
    // última linha incompleta fica centrada
    const last = n - (rows - 1) * cols;
    this.items.forEach((it, i) => {
      const [c, r] = cells[i];
      it.cell = cell;
      let xo = 0;
      if (r === rows - 1 && last < cols) xo = 0;
      it.x = x0 + (c + 0.5) * cell + xo;
      it.y = y0 + (r + 0.5) * cell;
    });
    // numeração em ordem de leitura, como nas pranchas impressas
    [...this.items].sort((p, q) => (Math.abs(p.y - q.y) > 1 ? p.y - q.y : p.x - q.x)).forEach((it, i) => (it.fig = i + 1));
    this.cellSize = cell;
  }

  matrix(it, W, H) {
    const sp = it.sp;
    const ext = Math.max(sp.w, sp.h) - 24;
    const s = (it.cell * 0.84) / ext;
    let m = M3.mul(M3.tr(-1, 1), M3.sc(2 / W, -2 / H));
    m = M3.mul(m, M3.tr(it.x, it.y));
    m = M3.mul(m, M3.sc(s, s));
    m = M3.mul(m, M3.tr(-sp.w / 2, -sp.h / 2));
    return m;
  }

  draw(rend, t, W, H, o = {}) {
    rend.begin();
    for (const it of this.items) {
      if (!it.asset.vao) continue;
      const T = it.rig.cfg.T;
      const ph = ((t * (o.speed ?? 1) + it.tOff) / T) % 1;
      rend.draw(it.asset, it.rig, ph, this.matrix(it, W, H), { glint: 0.6, light: [-0.5, 0.86] });
    }
  }

  pick(x, y) {
    return this.items.find((it) => Math.abs(x - it.x) < it.cell / 2 && Math.abs(y - it.y) < it.cell / 2);
  }
}
