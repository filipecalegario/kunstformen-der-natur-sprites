// Ambientes: cada exemplar vive como um indivíduo, com locomoção própria.
import { program, M3, mulberry32 } from './gl.js';
import { BG_VS, BG_FS, PT_VS, PT_FS } from './shaders.js';
import { Rig } from './motion.js';

const hex = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16) / 255);

export const HABITATS = {
  pelagico: {
    nome: 'Mar aberto', sub: 'radiolários, medusas, sifonóforos, diatomáceas',
    kind: 0, top: '#3d7f93', mid: '#134a5e', bot: '#05192a', ray: '#c9eef0', floor: 0,
    rays: 0.32, caus: 0.22, vignette: 0.55, grain: 0.012,
    pcol: '#d9efe6', drift: [0.0015, -0.006], psize: 3.2, tint: [0.96, 1.0, 1.03], fogAmt: 0.55,
    caustic: 0.18,
  },
  bentos: {
    nome: 'Fundo do mar', sub: 'ascídias, briozoários, estrelas, braquiópodes, lesmas-do-mar',
    kind: 1, top: '#3f8086', mid: '#1c4d57', bot: '#0d2c33', ray: '#d6f2e8', floor: 0.36,
    floorA: '#4b4a39', floorB: '#a5986f', rays: 0.22, caus: 0.1, vignette: 0.6, grain: 0.012,
    pcol: '#e3eedb', drift: [0.004, -0.002], psize: 2.6, tint: [0.98, 1.0, 1.0], fogAmt: 0.5,
    caustic: 0.22,
  },
  agua_doce: {
    nome: 'Lagoa', sub: 'desmídias, pediastros, diatomáceas de água doce',
    kind: 2, top: '#a5bd78', mid: '#587a42', bot: '#22351e', ray: '#f6f0b8', floor: 0.2,
    floorA: '#38361f', floorB: '#6d683b', rays: 0.4, caus: 0.18, vignette: 0.55, grain: 0.014,
    pcol: '#f0f3c6', drift: [0.002, 0.0015], psize: 2.4, tint: [1.0, 1.0, 0.95], fogAmt: 0.5,
    caustic: 0.15,
  },
  bosque: {
    nome: 'Chão da mata', sub: 'líquens e mixomicetos',
    kind: 3, top: '#46523f', mid: '#252d23', bot: '#121611', ray: '#efdfae', floor: 0.32,
    floorA: '#241a12', floorB: '#5b4631', rays: 0.5, caus: 0, vignette: 0.7, grain: 0.016,
    pcol: '#f3e2b2', drift: [0.003, 0.004], psize: 2.2, tint: [1.02, 0.99, 0.93], fogAmt: 0.45,
    caustic: 0,
  },
};

export class Background {
  constructor(gl) {
    this.gl = gl;
    this.bg = program(gl, BG_VS, BG_FS);
    this.pt = program(gl, PT_VS, PT_FS);
    this.quad = gl.createVertexArray();
    gl.bindVertexArray(this.quad);
    const b = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, b);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
    this.pvao = gl.createVertexArray();
    gl.bindVertexArray(this.pvao);
    const rnd = mulberry32(7);
    const N = 700, data = new Float32Array(N * 4);
    for (let i = 0; i < N; i++) data.set([rnd(), rnd(), Math.pow(rnd(), 0.7), rnd()], i * 4);
    const pb = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, pb);
    gl.bufferData(gl.ARRAY_BUFFER, data, gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 4, gl.FLOAT, false, 0, 0);
    this.nPt = N;
    gl.bindVertexArray(null);
  }

  draw(kindOrHab, t, W, H, particles = true) {
    const gl = this.gl, u = this.bg.u;
    const hb = typeof kindOrHab === 'string' ? null : kindOrHab;
    gl.disable(gl.BLEND);
    gl.useProgram(this.bg.p);
    gl.uniform1f(u.uTime, t);
    gl.uniform2f(u.uRes, W, H);
    if (hb) {
      gl.uniform1i(u.uKind, hb.kind);
      gl.uniform3fv(u.uTop, hex(hb.top)); gl.uniform3fv(u.uMid, hex(hb.mid)); gl.uniform3fv(u.uBot, hex(hb.bot));
      gl.uniform3fv(u.uRayCol, hex(hb.ray));
      gl.uniform3fv(u.uFloorA, hex(hb.floorA || '#000000')); gl.uniform3fv(u.uFloorB, hex(hb.floorB || '#000000'));
      gl.uniform1f(u.uFloorY, hb.floor); gl.uniform1f(u.uRays, hb.rays); gl.uniform1f(u.uCaus, hb.caus);
      gl.uniform1f(u.uGrain, hb.grain); gl.uniform1f(u.uVignette, hb.vignette);
    } else {
      gl.uniform1i(u.uKind, kindOrHab === 'papel' ? 4 : 5);
    }
    gl.bindVertexArray(this.quad);
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    if (hb && particles) {
      gl.enable(gl.BLEND);
      gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
      gl.useProgram(this.pt.p);
      const v = this.pt.u;
      gl.uniform1f(v.uTime, t); gl.uniform2f(v.uRes, W, H);
      gl.uniform2fv(v.uDrift, hb.drift); gl.uniform1f(v.uSize, hb.psize);
      gl.uniform3fv(v.uCol, hex(hb.pcol));
      gl.bindVertexArray(this.pvao);
      gl.drawArrays(gl.POINTS, 0, this.nPt);
    }
    gl.bindVertexArray(null);
  }
}

// --------------------------------------------------------------------------

const TAU = Math.PI * 2;

export class Scene {
  constructor(man, cache, habitatKey, seed = 1) {
    this.man = man;
    this.cache = cache;
    this.setHabitat(habitatKey, seed);
  }

  setHabitat(key, seed = (Math.random() * 1e9) | 0) {
    this.key = key;
    this.hab = HABITATS[key];
    this.rnd = mulberry32(seed);
    this.pool = this.man.specimens.filter((s) => s.habitat === key);
    this.agents = [];
    this.populated = false;
  }

  populate(W, H) {
    this.W = W; this.H = H;
    const rnd = this.rnd;
    const n = Math.round(Math.min(34, Math.max(14, (W * H) / 52000)));
    const pool = [...this.pool];
    for (let i = pool.length - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [pool[i], pool[j]] = [pool[j], pool[i]]; }
    const chosen = pool.slice(0, Math.min(n, pool.length));
    this.agents = chosen.map((sp, i) => this._agent(sp, W, H, i));
    this.populated = true;
  }

  add(sp) {
    const a = this._agent(sp, this.W, this.H, this.agents.length);
    a.z = 0.12; a.x = this.W * 0.5; this._placeFloor(a);
    this.agents.push(a);
    return a;
  }

  floorY(z) {
    if (!this.hab.floor) return null;
    const horizon = this.H * (1 - this.hab.floor);
    const front = this.H * 0.86;
    return front + (horizon + this.H * 0.02 - front) * z;
  }

  _agent(sp, W, H, i) {
    const rnd = this.rnd;
    const rig = new Rig(sp, (rnd() * 1e9) | 0);
    const asset = this.cache.get(sp);
    const z = this.hab.floor && ['sessile', 'crawl'].includes(sp.loc) ? Math.pow(rnd(), 1.3) : rnd();
    const big = { medusa: 1.15, sifonoforo: 1.1, sifonoforo_pendente: 1.2, diatomacea: 0.8, desmidia: 0.85, flagelado: 0.9 };
    const a = {
      sp, rig, asset, z,
      x: rnd() * W, y: (0.12 + rnd() * 0.76) * H,
      size: Math.min(H * 0.34, 330) * (big[sp.profile] || 1) * (0.78 + rnd() * 0.4)
        * (['sessile', 'crawl'].includes(sp.loc) && this.hab.floor ? 0.78 : 1),
      rot: 0, spin: rig.cfg.world.spin * (rnd() < 0.5 ? -1 : 1) * (0.6 + rnd() * 0.8),
      flip: 1, vx: 0, vy: 0, heading: rnd() * TAU,
      tOff: rnd() * 100, tScale: 0.9 + rnd() * 0.2, wander: rnd() * 100,
    };
    // orientação: medusas e radiais giram livres; corpos com base ficam em pé
    if (['drift', 'swim', 'tumble'].includes(sp.loc) && !sp.spine) a.rot = rnd() * TAU;
    if (sp.loc === 'crawl' && sp.spine && sp.spine.mode === 'end') {
      const P = sp.spine.pts, hx = P[0][0] - P[31][0];
      a.dir = rnd() < 0.5 ? -1 : 1;
      a.flip = Math.sign(hx || 1) === a.dir ? 1 : -1;
    } else if (sp.loc === 'crawl') {
      a.dir = rnd() < 0.5 ? -1 : 1;
      a.rot = rnd() * TAU;
    }
    if (sp.loc === 'sessile' && rnd() < 0.5 && !sp.pivot) a.flip = -1;
    this._placeFloor(a);
    if (sp.loc === 'float') a.y = (0.08 + rnd() * 0.22) * H;
    // no bosque, o que deriva vive na película de água junto ao chão
    if (this.key === 'bosque' && !a.onFloor) { a.y = (0.5 + rnd() * 0.3) * H; a.size *= 0.7; a.lowBand = true; }
    if (sp.loc === 'hang') a.y = (0.1 + rnd() * 0.25) * H;
    return a;
  }

  _placeFloor(a) {
    const fy = this.floorY(a.z);
    if (fy == null || !['sessile', 'crawl'].includes(a.sp.loc)) return;
    a.onFloor = true;
    a.y = fy;
  }

  scaleOf(a) {
    return (a.size * (1 - 0.62 * a.z)) / (2 * a.sp.R);
  }

  // ponto da textura que fica no chão (base, pivô ou ponto mais baixo do corpo)
  footOf(sp) {
    if (sp.base) return sp.base;
    if (sp.pivot && sp.profile === 'concha') return [sp.center[0], sp.h - 14];
    return [sp.center[0], sp.center[1] + sp.R * 0.82];
  }

  worldMatrix(a, W, H) {
    const s = this.scaleOf(a);
    const sp = a.sp;
    let anchor = sp.center;
    if (a.onFloor && a.sp.loc === 'sessile') anchor = this.footOf(sp);
    if (a.onFloor && a.sp.loc === 'crawl') anchor = [sp.center[0], sp.center[1] + sp.R * 0.35];
    if (sp.loc === 'hang' && sp.base) anchor = sp.base;
    let m = M3.mul(M3.tr(-1, 1), M3.sc(2 / W, -2 / H));
    m = M3.mul(m, M3.tr(a.x, a.y));
    m = M3.mul(m, M3.rot(a.rot));
    m = M3.mul(m, M3.sc(s * a.flip, s));
    m = M3.mul(m, M3.tr(-anchor[0], -anchor[1]));
    return m;
  }

  update(dt, t, W, H) {
    if (W !== this.W || H !== this.H) {
      const sx = W / (this.W || W), sy = H / (this.H || H);
      this.agents.forEach((a) => { a.x *= sx; a.y *= sy; });
      this.W = W; this.H = H;
      this.agents.forEach((a) => this._placeFloor(a));
    }
    const cur = this.hab.drift;
    for (const a of this.agents) {
      const sp = a.sp, s = this.scaleOf(a);
      const half = sp.R * s;
      const par = 1 - 0.6 * a.z;
      a.wander += dt * 0.07;
      const wx = Math.sin(a.wander * 1.3) + Math.sin(a.wander * 0.71 + 2);
      const wy = Math.cos(a.wander * 1.1) + Math.sin(a.wander * 0.53 + 1);
      switch (sp.loc) {
        case 'swim': {
          const T = a.rig.cfg.T * a.tScale;
          const ph = ((t + a.tOff) / T) % 1;
          const p1 = a.rig.pulseAt(ph), p0 = a.rig.pulseAt(((t - dt + a.tOff) / T) % 1);
          const thrust = Math.max(0, p1 - p0);
          a.heading += (wx * 0.08) * dt;
          // tende a subir, sem fugir da tela
          const hx = Math.cos(a.heading), hy = Math.sin(a.heading) - 0.5;
          a.vx += hx * thrust * 260 * par; a.vy += hy * thrust * 260 * par;
          a.vx *= Math.exp(-dt * 1.2); a.vy *= Math.exp(-dt * 1.2);
          a.vy += 3 * dt;  // afunda devagar entre os pulsos
          break;
        }
        case 'float':
          a.vx = (cur[0] * 900 + wx * 4) * par; a.vy = Math.sin(t * 0.6 + a.tOff) * 3;
          a.rot = Math.sin(t * 0.3 + a.tOff) * 0.06;
          break;
        case 'hang':
          a.vx = (cur[0] * 900 + wx * 3) * par; a.vy = Math.sin(t * 0.45 + a.tOff) * 4;
          break;
        case 'crawl': {
          if (sp.spine && sp.spine.mode === 'end') {
            a.vx = a.dir * (7 + 4 * Math.sin(t * 0.7 + a.tOff)) * par;
          } else {
            a.vx = a.dir * 3 * par;
            a.rot += a.dir * 0.004 * dt;
          }
          a.vy = 0;
          break;
        }
        case 'sessile':
          a.vx = 0; a.vy = 0;
          break;
        case 'tumble':
          a.rot += 0.18 * dt;
          a.vx = (cur[0] * 600 + wx * 5) * par; a.vy = (wy * 4) * par;
          break;
        default: {
          // deriva: corrente + passeio aleatório; penadas deslizam ao longo do eixo
          a.vx = (cur[0] * 1200 + wx * 6) * par;
          a.vy = (-cur[1] * 400 + wy * 5) * par;
          if (sp.profile === 'diatomacea' && sp.elong >= 1.35) {
            const ang = sp.axis + a.rot, g = Math.sin((t + a.tOff) * 0.35) * 14 * par;
            a.vx += Math.cos(ang) * g; a.vy += Math.sin(ang) * g;
          }
        }
      }
      a.x += a.vx * dt; a.y += a.vy * dt;
      a.rot += a.spin * dt;
      // limites: dá a volta pelas bordas (os rastejantes viram)
      const m = half * 1.3;
      if (sp.loc === 'crawl') {
        if (a.x < m * 0.5 && a.dir < 0) { a.dir = 1; a.flip *= sp.spine ? -1 : 1; }
        if (a.x > W - m * 0.5 && a.dir > 0) { a.dir = -1; a.flip *= sp.spine ? -1 : 1; }
      } else if (sp.loc !== 'sessile') {
        if (a.x < -m) a.x = W + m; if (a.x > W + m) a.x = -m;
        if (a.lowBand) { a.vy += ((0.65 * H) - a.y) * 0.02 * dt; if (a.y < 0.45 * H) a.y = 0.45 * H; }
        if (sp.loc === 'swim' || sp.loc === 'drift' || sp.loc === 'tumble') {
          if (a.y < -m) a.y = H + m; if (a.y > H + m) a.y = -m;
          const fy = this.floorY(a.z);
          if (fy && a.y > fy - half * 0.4) { a.vy -= 20 * dt; a.y -= (a.y - (fy - half * 0.4)) * 0.02; }
        }
      }
    }
    this.agents.sort((p, q) => q.z - p.z);
  }

  draw(rend, t, W, H, o = {}) {
    const hb = this.hab;
    const fog = hex(hb.mid);
    rend.begin();
    for (const a of this.agents) {
      if (!a.asset.vao) continue;
      const T = a.rig.cfg.T * a.tScale;
      const ph = (((t * (o.speed ?? 1)) + a.tOff) / T) % 1;
      const focus = 0.22;
      rend.draw(a.asset, a.rig, ph, this.worldMatrix(a, W, H), {
        fog, fogAmt: hb.fogAmt * a.z, lod: Math.min(2.6, Math.abs(a.z - focus) * 3.2),
        tint: hb.tint, caustic: hb.caustic ? [hb.caustic * (1 - a.z), 0.012, t * 0.6] : [0, 0, 0],
        alpha: a === o.hover ? 1 : 1, glint: 1,
      });
    }
  }

  pick(x, y, W, H) {
    for (let i = this.agents.length - 1; i >= 0; i--) {
      const a = this.agents[i];
      const m = this.worldMatrix(a, W, H);
      const [cx, cy] = M3.apply(m, a.sp.center[0], a.sp.center[1]);
      const sx = (cx + 1) * 0.5 * W, sy = (1 - cy) * 0.5 * H;
      const r = a.sp.R * this.scaleOf(a) * 0.7;
      if ((x - sx) ** 2 + (y - sy) ** 2 < r * r) return { a, sx, sy, r };
    }
    return null;
  }
}
