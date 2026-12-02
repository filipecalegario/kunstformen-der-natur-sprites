// Carrega um exemplar: textura + campos geométricos -> malha na GPU.
import { textureFromImage, loadImage, loadPixels } from './gl.js';

const CUT_G = 2.6;   // corta arestas cuja diferença geodésica excede CUT_G vezes o comprimento

export class SpecimenAsset {
  constructor(spec, manifest) {
    this.spec = spec;
    this.man = manifest;
    this.ready = null;
  }

  load(gl, tier = 'tex') {
    if (!this.ready) this.ready = this._load(gl, tier);
    return this.ready;
  }

  async _load(gl, tier) {
    const sp = this.spec;
    const [img, field] = await Promise.all([
      loadImage(`assets/${tier}/${sp.id}.webp`),
      loadPixels(`assets/field/${sp.id}.png`),
    ]);
    this.tex = textureFromImage(gl, img);
    this._buildMesh(gl, field);
    return this;
  }

  _buildMesh(gl, field) {
    const sp = this.spec, man = this.man;
    const [gw, gh, S] = sp.grid;
    const W = sp.w, H = sp.h, R = sp.R;
    const d = field.data, fw = field.w;
    const px = (tile, i, j) => ((tile * gh + j) * fw + i) * 4;
    const N = gw * gh;
    const g = new Float32Array(N), thick = new Float32Array(N), cover = new Float32Array(N);
    const theta = new Float32Array(N), s = new Float32Array(N), comp = new Uint8Array(N);
    const width = new Float32Array(N), tx = new Float32Array(N), ty = new Float32Array(N);
    const nx = new Float32Array(N), ny = new Float32Array(N);
    for (let j = 0; j < gh; j++) for (let i = 0; i < gw; i++) {
      const k = j * gw + i;
      let o = px(0, i, j);
      g[k] = ((d[o] * 256 + d[o + 1]) / 65535) * man.G_SCALE;
      thick[k] = d[o + 2] / 255 * man.T_SCALE;
      o = px(1, i, j);
      cover[k] = d[o] / 255;
      theta[k] = d[o + 1] / 255 * Math.PI * 2;
      s[k] = d[o + 2] / 255;
      o = px(2, i, j);
      comp[k] = Math.round(d[o] / 16);
      width[k] = d[o + 1] / 255 * man.T_SCALE;
      tx[k] = d[o + 2] / 127.5 - 1;
      o = px(3, i, j);
      ty[k] = d[o] / 127.5 - 1;
      nx[k] = d[o + 1] / 127.5 - 1;
      ny[k] = d[o + 2] / 127.5 - 1;
    }
    // índice de vértice compacto (só nós cobertos)
    const vid = new Int32Array(N).fill(-1);
    let nv = 0;
    for (let k = 0; k < N; k++) if (cover[k] > 0.02) vid[k] = nv++;
    const attr = new Float32Array(nv * 12);
    for (let j = 0; j < gh; j++) for (let i = 0; i < gw; i++) {
      const k = j * gw + i, v = vid[k];
      if (v < 0) continue;
      const o = v * 12;
      attr[o] = Math.min(i * S, W - 1); attr[o + 1] = Math.min(j * S, H - 1);
      attr[o + 2] = g[k]; attr[o + 3] = thick[k];
      attr[o + 4] = theta[k]; attr[o + 5] = s[k]; attr[o + 6] = comp[k]; attr[o + 7] = width[k];
      attr[o + 8] = tx[k]; attr[o + 9] = ty[k]; attr[o + 10] = nx[k]; attr[o + 11] = ny[k];
    }
    const spineLen = sp.spine ? sp.spine.len : 0;
    const spineComp = sp.spine ? sp.spine.comp : -1;
    const sameBody = (a, b, dist) => {
      if (comp[a] !== comp[b]) return false;
      if (Math.abs(g[a] - g[b]) * R > CUT_G * dist) return false;
      // autocontato: partes distantes ao longo do corpo que só se encostam
      if (comp[a] === spineComp && Math.abs(s[a] - s[b]) * spineLen > Math.max(0.1 * spineLen, 30)) return false;
      if (g[a] > 0.03 && g[b] > 0.03 && !sp.spine) {
        let dt = Math.abs(theta[a] - theta[b]);
        dt = Math.min(dt, Math.PI * 2 - dt);
        if (dt > 0.9) return false;
      }
      return true;
    };
    const idx = [];
    let culled = 0;
    const diag = S * Math.SQRT2;
    for (let j = 0; j < gh - 1; j++) for (let i = 0; i < gw - 1; i++) {
      const a = j * gw + i, b = a + 1, c = a + gw, e = c + 1;
      // escolhe a diagonal que liga os nós mais parecidos (menos cortes)
      const d1 = Math.abs(g[a] - g[e]), d2 = Math.abs(g[b] - g[c]);
      const tris = d1 <= d2 ? [[a, b, e], [a, e, c]] : [[a, b, c], [b, e, c]];
      for (const [p0, p1, p2] of tris) {
        if (vid[p0] < 0 || vid[p1] < 0 || vid[p2] < 0) continue;
        if (cover[p0] + cover[p1] + cover[p2] < 0.05) continue;
        const L = (x, y) => ((x % gw) !== (y % gw) && Math.floor(x / gw) !== Math.floor(y / gw)) ? diag : S;
        if (!sameBody(p0, p1, L(p0, p1)) || !sameBody(p1, p2, L(p1, p2)) || !sameBody(p0, p2, L(p0, p2))) { culled++; continue; }
        // em px (y para baixo) a ordem a,b,e é horária na tela; mantemos uma só orientação
        idx.push(vid[p0], vid[p2], vid[p1]);
      }
    }
    this.nTri = idx.length / 3;
    this.nVert = nv;
    this.culled = culled;
    this.vao = gl.createVertexArray();
    gl.bindVertexArray(this.vao);
    this.vbo = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, this.vbo);
    gl.bufferData(gl.ARRAY_BUFFER, attr, gl.STATIC_DRAW);
    for (let l = 0; l < 3; l++) {
      gl.enableVertexAttribArray(l);
      gl.vertexAttribPointer(l, 4, gl.FLOAT, false, 48, l * 16);
    }
    this.ibo = gl.createBuffer();
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, this.ibo);
    this.indices = new Uint32Array(idx);
    gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, this.indices, gl.STATIC_DRAW);
    gl.bindVertexArray(null);
  }

  wire(gl) {
    if (this.wvao) return this.wvao;
    const idx = this.indices, lines = new Uint32Array(idx.length * 2);
    for (let t = 0; t < idx.length; t += 3) {
      const o = t * 2;
      lines[o] = idx[t]; lines[o + 1] = idx[t + 1];
      lines[o + 2] = idx[t + 1]; lines[o + 3] = idx[t + 2];
      lines[o + 4] = idx[t + 2]; lines[o + 5] = idx[t];
    }
    this.wvao = gl.createVertexArray();
    gl.bindVertexArray(this.wvao);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.vbo);
    for (let l = 0; l < 3; l++) {
      gl.enableVertexAttribArray(l);
      gl.vertexAttribPointer(l, 4, gl.FLOAT, false, 48, l * 16);
    }
    const b = gl.createBuffer();
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, b);
    gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, lines, gl.STATIC_DRAW);
    this.nWire = lines.length;
    gl.bindVertexArray(null);
    return this.wvao;
  }

  dispose(gl) {
    if (this.tex) gl.deleteTexture(this.tex);
    if (this.vbo) gl.deleteBuffer(this.vbo);
    if (this.ibo) gl.deleteBuffer(this.ibo);
    if (this.vao) gl.deleteVertexArray(this.vao);
    this.ready = null;
  }
}

export class AssetCache {
  constructor(gl, manifest, tier = 'tex', max = 90) {
    this.gl = gl; this.man = manifest; this.tier = tier; this.max = max;
    this.map = new Map();
  }
  get(spec) {
    let a = this.map.get(spec.id);
    if (a) { this.map.delete(spec.id); this.map.set(spec.id, a); return a; }
    a = new SpecimenAsset(spec, this.man);
    this.map.set(spec.id, a);
    a.load(this.gl, this.tier);
    if (this.map.size > this.max) {
      const [k, old] = this.map.entries().next().value;
      this.map.delete(k);
      old.ready?.then(() => old.dispose(this.gl));
    }
    return a;
  }
}
