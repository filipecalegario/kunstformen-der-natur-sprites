// Exportação: folhas de sprites em laço perfeito e controle de dobras.
import { createGL, M3 } from './gl.js';
import { SpriteRenderer } from './renderer.js';
import { SpecimenAsset } from './sprite.js';
import { Rig } from './motion.js';

let ctx = null;
function getCtx() {
  if (ctx) return ctx;
  const cv = document.createElement('canvas');
  const gl = createGL(cv, { alpha: true, preserve: true });
  ctx = { cv, gl, rend: new SpriteRenderer(gl), assets: new Map() };
  return ctx;
}

async function assetFor(man, sp) {
  const c = getCtx();
  let a = c.assets.get(sp.id);
  if (!a) {
    a = new SpecimenAsset(sp, man);
    c.assets.set(sp.id, a);
    if (c.assets.size > 6) {
      const [k, old] = c.assets.entries().next().value;
      c.assets.delete(k); old.ready?.then(() => old.dispose(c.gl));
    }
  }
  await a.load(c.gl);
  return a;
}

// margem: a deformação pode sair da caixa de repouso
function cellMatrix(sp, cell, margin = 1.22) {
  const ext = Math.max(sp.w, sp.h) * margin;
  const s = cell / ext;
  let m = M3.mul(M3.tr(-1, 1), M3.sc(2 / cell, -2 / cell));
  m = M3.mul(m, M3.tr(cell / 2, cell / 2));
  m = M3.mul(m, M3.sc(s, s));
  return M3.mul(m, M3.tr(-sp.w / 2, -sp.h / 2));
}

export async function spriteSheet(man, sp, { frames = 48, cell = 256, seed = 1, layers } = {}) {
  const c = getCtx(), gl = c.gl;
  const asset = await assetFor(man, sp);
  const rig = new Rig(sp, seed);
  c.cv.width = cell; c.cv.height = cell;
  const cols = Math.ceil(Math.sqrt(frames)), rows = Math.ceil(frames / cols);
  const atlas = document.createElement('canvas');
  atlas.width = cols * cell; atlas.height = rows * cell;
  const ax = atlas.getContext('2d');
  const W = cellMatrix(sp, cell);
  for (let i = 0; i < frames; i++) {
    gl.viewport(0, 0, cell, cell);
    gl.clearColor(0, 0, 0, 0);
    gl.clear(gl.COLOR_BUFFER_BIT);
    c.rend.begin();
    c.rend.draw(asset, rig, i / frames, W, { layers });
    gl.finish();
    ax.drawImage(c.cv, (i % cols) * cell, Math.floor(i / cols) * cell);
  }
  const meta = {
    id: sp.id, nome: sp.name, grupo: sp.group, perfil: sp.profile,
    frames, cols, rows, cell, loopSeconds: rig.cfg.T, fps: +(frames / rig.cfg.T).toFixed(3),
    licenca: 'CC BY-SA (alfa de Scott Draves, draves.org/pix/kdn; desenhos de Ernst Haeckel, domínio público)',
  };
  return { canvas: atlas, meta };
}

// fração de pixels em triângulos invertidos (dobras), por quadro
export async function foldCheck(man, sp, { frames = 24, cell = 256, seed = 1 } = {}) {
  const c = getCtx(), gl = c.gl;
  const asset = await assetFor(man, sp);
  const rig = new Rig(sp, seed);
  c.cv.width = cell; c.cv.height = cell;
  const W = cellMatrix(sp, cell);
  const buf = new Uint8Array(cell * cell * 4);
  let worst = 0, worstFrame = 0, total = 0;
  for (let i = 0; i < frames; i++) {
    gl.viewport(0, 0, cell, cell);
    gl.clearColor(0, 0, 0, 0);
    gl.clear(gl.COLOR_BUFFER_BIT);
    c.rend.begin();
    gl.disable(gl.BLEND);
    c.rend.draw(asset, rig, i / frames, W, { debug: 1 });
    gl.readPixels(0, 0, cell, cell, gl.RGBA, gl.UNSIGNED_BYTE, buf);
    let red = 0, any = 0;
    for (let k = 0; k < buf.length; k += 4) {
      if (buf[k + 3] > 8) { any++; if (buf[k] > 240 && buf[k + 1] < 10 && buf[k + 2] > 15 && buf[k + 2] < 40) red++; }
    }
    const f = any ? red / any : 0;
    total += f;
    if (f > worst) { worst = f; worstFrame = i; }
  }
  return { id: sp.id, worst, worstFrame, mean: total / frames, tris: asset.nTri, verts: asset.nVert };
}

export function download(name, dataOrCanvas) {
  const a = document.createElement('a');
  a.download = name;
  if (dataOrCanvas instanceof HTMLCanvasElement) a.href = dataOrCanvas.toDataURL('image/png');
  else a.href = URL.createObjectURL(new Blob([dataOrCanvas], { type: 'application/json' }));
  a.click();
}

// imagem de um quadro com as dobras em vermelho (depuração)
export async function foldSnapshot(man, sp, ph, cell = 400, opts = {}) {
  const c = getCtx(), gl = c.gl;
  const asset = await assetFor(man, sp);
  const rig = new Rig(sp, opts.seed ?? 1);
  c.cv.width = cell; c.cv.height = cell;
  gl.viewport(0, 0, cell, cell);
  gl.clearColor(0.1, 0.1, 0.12, 1);
  gl.clear(gl.COLOR_BUFFER_BIT);
  c.rend.begin();
  c.rend.draw(asset, rig, ph, cellMatrix(sp, cell), { debug: 1, layers: opts.layers });
  return c.cv.toDataURL('image/png');
}
