// Programas de movimento.
//
// Cada perfil descreve como um tipo de organismo se move, em camadas que o
// shader de vértice sabe calcular. Os parâmetros finais vêm de três fontes:
// o perfil (biologia do grupo), a análise da forma (simetria, núcleo,
// esqueleto, componentes) e os ajustes anotados à mão para cada exemplar.
//
// Todas as frequências temporais são números inteiros de ciclos por laço (T),
// de modo que qualquer exemplar fecha um laço perfeito: é isso que permite
// exportar folhas de sprites sem emenda.
import { mulberry32, hashStr } from './gl.js';

const TAU = Math.PI * 2;

export const LAYERS = [
  ['breathe', 'respiração'], ['pulse', 'pulso da umbrela'], ['bend', 'flexão dos membros'],
  ['swirl', 'varredura dos braços'], ['cilia', 'cílios e axópodes'], ['ripple', 'ondulação da borda'],
  ['peri', 'peristalse'], ['retract', 'recolhimento'], ['blobs', 'células e zooides'],
  ['twist', 'espirais'], ['spine', 'esqueleto'], ['rigid', 'inclinação e balanço'],
];

const Z = () => ({
  T: 12,
  breathe: { amp: 0, cyc: 1, lobe: 0, rad: 0 },
  pulse: { amp: 0, cyc: 1, lag: 0.3, lobe: 0 },
  bend: { K: 0, k: 3, cyc: 1, m: 0, g0: 0, stiff: 0.3, noise: 0, flexT: 0.04 },
  swirl: { amp: 0, m: 0, cyc: 1, g0: 0.1 },
  cilia: { amp: 0, thick: 0.008, cyc: 8, k: 3 },
  ripple: { amp: 0, m: 8, cyc: 1, edge: 0.03, alongS: false },
  peri: { amp: 0, k: 2, cyc: 1, alongS: false },
  retract: { amp: 0, cyc: 1, g0: 0.1, len: 0.3 },
  blobs: { amp: 0, cyc: 2, mode: 0, wave: 0 },
  twist: { amp: 0, cyc: 1 },
  tilt: { amp: 0, cyc: 1, persp: 3.5 },
  rock: { amp: 0, cyc: 1 },
  spine: { base: 0, baseCyc: 1, curv: 0, k: 1, cyc: 1, env0: 1, gust: false },
  split: { amp: 0, cyc: 1 },
  glint: 0, tiltShade: 0.35,
  world: { spin: 0, speed: 1 },
});

// --------------------------------------------------------------------------
// perfis

const PROFILES = {
  radiolario(c, sp) {
    c.T = 16;
    c.breathe = { amp: 0.012, cyc: 2, lobe: 0, rad: 0 };
    c.cilia = { amp: 0.006, thick: 0.008, cyc: 8, k: 3 };
    c.tilt = { amp: 0.17, cyc: 1, persp: 3.5 };
    c.glint = 0.35;
    c.world.spin = 0.05;
  },
  radiolario_macio(c, sp) {
    PROFILES.radiolario(c, sp);
    c.bend = { K: 0.3, k: 2.5, cyc: 2, m: 1, g0: 0.0, stiff: 0.45, noise: 0.5, flexT: 0.05 };
    c.glint = 0.15;
  },
  colonia_radiolario(c, sp) {
    c.T = 16;
    c.breathe = { amp: 0.018, cyc: 2, lobe: 0, rad: 0.9 };
    c.cilia = { amp: 0.007, thick: 0.008, cyc: 8, k: 3 };
    c.blobs = { amp: 0.13, cyc: 3, mode: 0, wave: 0 };
    c.bend = { K: 0.45, k: 3, cyc: 2, m: 1, g0: 0.05, stiff: 0.15, noise: 0.4, flexT: 0.03 };
    c.tilt = { amp: 0.1, cyc: 1, persp: 3.5 };
    c.glint = 0.1;
    c.world.spin = 0.035;
    if (/yellow|trumpets|horns|blades|magenta/.test(sp.id)) c.blobs.mode = 1; // simbiontes derivam
    if (/ring/.test(sp.id)) { c.blobs.wave = 1; c.blobs.amp = 0.1; }
  },
  larva(c) {
    c.T = 8;
    c.cilia = { amp: 0.012, thick: 0.01, cyc: 16, k: 6 };
    c.breathe = { amp: 0.014, cyc: 1, lobe: 0, rad: 0 };
    c.tilt = { amp: 0.08, cyc: 1, persp: 3.5 };
    c.world.spin = 0.22;
  },
  foraminifero(c) {
    c.T = 18;
    c.tilt = { amp: 0.2, cyc: 1, persp: 3.2 };
    c.glint = 0.22;
    c.cilia = { amp: 0.003, thick: 0.006, cyc: 6, k: 2 };
    c.world.spin = 0.04;
  },
  diatomacea(c, sp) {
    c.T = 14;
    c.tilt = { amp: 0.22, cyc: 1, persp: 3.2 };
    c.glint = 0.75;
    c.tiltShade = 0.45;
    c.world.spin = sp.elong < 1.35 ? 0.06 : 0.0;
  },
  desmidia(c) {
    c.T = 16;
    c.tilt = { amp: 0.17, cyc: 1, persp: 3.5 };
    c.breathe = { amp: 0.005, cyc: 1, lobe: 0, rad: 0 };
    c.glint = 0.3;
    c.world.spin = 0.03;
  },
  pediastrum(c) {
    c.T = 16;
    c.tilt = { amp: 0.14, cyc: 1, persp: 3.5 };
    c.blobs = { amp: 0.09, cyc: 2, mode: 0, wave: 0 };
    c.breathe = { amp: 0.007, cyc: 1, lobe: 0, rad: 0.9 };
    c.cilia = { amp: 0.003, thick: 0.008, cyc: 6, k: 2 };
    c.glint = 0.2;
    c.world.spin = 0.04;
  },
  medusa(c, sp) {
    c.T = 6;
    const fast = /cubomedusae/.test(sp.id), slow = /discomedusae|peromedusae/.test(sp.id);
    if (slow) c.T = 8;
    c.pulse = { amp: fast ? 0.13 : 0.105, cyc: 4, lag: 0.32, lobe: 0.22 };
    c.bend = { K: 0.85, k: 4, cyc: 4, m: 1, g0: 0.04, stiff: 0.25, noise: 0.3, flexT: 0.04 };
    c.ripple = { amp: 0.006, m: 16, cyc: 4, edge: 0.02, alongS: false };
    c.cilia = { amp: 0.004, thick: 0.007, cyc: 12, k: 4 };
    c.tilt = { amp: 0.07, cyc: 1, persp: 3.5 };
    c.tiltShade = 0.25;
    c.world.spin = 0.015;
  },
  sifonoforo(c, sp) {
    c.T = 10;
    c.breathe = { amp: 0.01, cyc: 2, lobe: 0, rad: 0 };
    c.bend = { K: 0.7, k: 3.5, cyc: 3, m: 2, g0: 0.05, stiff: 0.2, noise: 0.4, flexT: 0.04 };
    c.cilia = { amp: 0.008, thick: 0.008, cyc: 9, k: 4 };
    c.ripple = { amp: 0.007, m: 12, cyc: 2, edge: 0.03, alongS: false };
    c.blobs = { amp: 0.16, cyc: 4, mode: 0, wave: 2 };
    c.tilt = { amp: 0.08, cyc: 1, persp: 3.5 };
    c.world.spin = 0.02;
  },
  sifonoforo_pendente(c) {
    c.T = 10;
    c.spine = { base: 0.07, baseCyc: 1, curv: 0.45, k: 1.2, cyc: 2, env0: 0.3, gust: false };
    c.bend = { K: 0.55, k: 3.5, cyc: 3, m: 0, g0: 0.02, stiff: 0.2, noise: 0.9, flexT: 0.04 };
    c.cilia = { amp: 0.01, thick: 0.009, cyc: 10, k: 4 };
    c.blobs = { amp: 0.17, cyc: 4, mode: 0, wave: 0 };
    c.breathe = { amp: 0.008, cyc: 2, lobe: 0, rad: 0 };
  },
  ascidia(c, sp) {
    c.T = 12;
    c.breathe = { amp: 0.014, cyc: 1, lobe: 0.012, rad: 0.95 };
    c.blobs = { amp: 0.2, cyc: 3, mode: 0, wave: 0 };
    c.cilia = { amp: 0.004, thick: 0.008, cyc: 8, k: 3 };
    c.tilt = { amp: 0.05, cyc: 1, persp: 3.5 };
    if (sp.spine) c.spine = { base: 0.035, baseCyc: 1, curv: 0.05, k: 0.6, cyc: 1, env0: 1, gust: false };
  },
  ascidia_ramos(c, sp) {
    PROFILES.ascidia(c, sp);
    c.bend = { K: 0.4, k: 3, cyc: 2, m: 1, g0: 0.05, stiff: 0.3, noise: 0.6, flexT: 0.05 };
    c.cilia.amp = 0.006;
  },
  briozoario(c, sp) {
    c.T = 14;
    if (sp.spine) c.spine = { base: 0.03, baseCyc: 1, curv: 0.16, k: 0.9, cyc: 1, env0: 1, gust: false };
    c.bend = { K: 0.4, k: 4, cyc: 3, m: 0, g0: 0.05, stiff: 0.15, noise: 0.85, flexT: 0.035 };
    c.cilia = { amp: 0.01, thick: 0.012, cyc: 10, k: 5 };
    c.retract = { amp: 0.32, cyc: 1, g0: 0.12, len: 0.3 };
    if (!sp.spine) { c.bend.m = 1; c.retract.g0 = 0.35; }
  },
  teca(c, sp) {
    c.T = 14;
    c.tilt = { amp: 0.13, cyc: 1, persp: 3.5 };
    c.glint = 0.14;
    c.breathe = { amp: 0.005, cyc: 1, lobe: 0, rad: 0 };
    c.cilia = { amp: 0.005, thick: 0.007, cyc: 8, k: 3 };
    if (sp.spine) { c.spine = { base: 0.05, baseCyc: 1, curv: 0.0, k: 1, cyc: 1, env0: 1, gust: false }; c.tilt.amp = 0.08; }
    c.world.spin = sp.spine ? 0 : 0.02;
  },
  teca_bracos(c, sp) {
    PROFILES.teca(c, sp);
    c.bend = { K: 0.65, k: 2.5, cyc: 2, m: 1, g0: 0.0, stiff: 0.3, noise: 0.3, flexT: 0.05 };
    c.cilia.amp = 0.008;
    if (sp.spine) c.bend.m = 0, c.bend.noise = 0.8;
  },
  pedunculado(c) {
    c.T = 12;
    c.spine = { base: 0.06, baseCyc: 1, curv: 0.38, k: 1.1, cyc: 1, env0: 1, gust: false };
    c.bend = { K: 0.4, k: 3, cyc: 2, m: 0, g0: 0.03, stiff: 0.25, noise: 0.75, flexT: 0.04 };
    c.cilia = { amp: 0.006, thick: 0.009, cyc: 9, k: 4 };
    c.glint = 0.15;
  },
  pedunculado_seco(c) {
    c.T = 10;
    c.spine = { base: 0.03, baseCyc: 1, curv: 0.18, k: 0.8, cyc: 1, env0: 1, gust: true };
    c.bend = { K: 0.12, k: 2, cyc: 2, m: 0, g0: 0.03, stiff: 0.4, noise: 1.0, flexT: 0.05 };
    c.tilt = { amp: 0.04, cyc: 1, persp: 3.5 };
  },
  liquen_ereto(c, sp) {
    c.T = 10;
    if (sp.spine) c.spine = { base: 0.02, baseCyc: 1, curv: 0.12, k: 0.8, cyc: 1, env0: 1, gust: true };
    c.bend = { K: 0.16, k: 2, cyc: 2, m: sp.spine ? 0 : 1, g0: 0.03, stiff: 0.45, noise: 1.0, flexT: 0.05 };
    c.breathe = { amp: 0.004, cyc: 1, lobe: 0, rad: 0 };
    if (!sp.spine) c.swirl = { amp: 0.02, m: 0, cyc: 1, g0: 0.1 };
  },
  liquen_folhoso(c, sp) {
    c.T = 20;
    c.breathe = { amp: 0.012, cyc: 1, lobe: 0.006, rad: 0 };
    c.ripple = { amp: 0.008, m: 7, cyc: 1, edge: 0.04, alongS: false };
    c.tilt = { amp: 0.04, cyc: 1, persp: 3.5 };
  },
  esporangio(c, sp) {
    PROFILES.pedunculado_seco(c, sp);
    c.spine.base = 0.025; c.spine.curv = 0.12;
    c.bend.K = 0.1;
  },
  plasmodio(c) {
    c.T = 20;
    c.breathe = { amp: 0.024, cyc: 2, lobe: 0.014, rad: 0.95 };
    c.ripple = { amp: 0.006, m: 9, cyc: 2, edge: 0.05, alongS: false };
    c.peri = { amp: 0.06, k: 1.5, cyc: 2, alongS: false };
    c.tilt = { amp: 0.05, cyc: 1, persp: 3.5 };
  },
  flagelado(c) {
    c.T = 3;
    c.bend = { K: 2.2, k: 9, cyc: 6, m: 0, g0: 0.03, stiff: 0.05, noise: 0, flexT: 0.03 };
    c.breathe = { amp: 0.02, cyc: 3, lobe: 0, rad: 0 };
    c.tilt = { amp: 0.06, cyc: 1, persp: 3.5 };
  },
  ameba(c) {
    c.T = 12;
    c.bend = { K: 0.5, k: 1.5, cyc: 1, m: 1, g0: 0.0, stiff: 0.6, noise: 0.8, flexT: 0.08 };
    c.ripple = { amp: 0.01, m: 5, cyc: 1, edge: 0.08, alongS: false };
    c.breathe = { amp: 0.015, cyc: 1, lobe: 0.03, rad: 0 };
  },
  lesma(c) {
    c.T = 8;
    c.spine = { base: 0, baseCyc: 1, curv: 0.32, k: 1.0, cyc: 1, env0: 0.25, gust: false, free: true };
    c.peri = { amp: 0.04, k: 3, cyc: 2, alongS: true };
    c.bend = { K: 0.6, k: 3, cyc: 2, m: 0, g0: 0.04, stiff: 0.2, noise: 0.85, flexT: 0.035 };
    c.cilia = { amp: 0.006, thick: 0.008, cyc: 8, k: 3 };
    c.ripple = { amp: 0.006, m: 9, cyc: 2, edge: 0.02, alongS: true };
  },
  verme(c, sp) {
    c.T = 5;
    if (sp.spine) {
      c.spine = { base: 0, baseCyc: 1, curv: 1.1, k: 1.6, cyc: 2, env0: 0.35, gust: false, free: true };
      c.ripple = { amp: 0.01, m: 8, cyc: 4, edge: 0.04, alongS: true };
    }
    c.bend = { K: 0.8, k: 3, cyc: 2, m: 0, g0: 0.03, stiff: 0.25, noise: 0.5, flexT: 0.04 };
  },
  verme_lento(c) {
    c.T = 16;
    c.spine = { base: 0, baseCyc: 1, curv: 0.5, k: 1.2, cyc: 1, env0: 0.6, gust: false, free: true };
    c.peri = { amp: 0.03, k: 4, cyc: 2, alongS: true };
    c.cilia = { amp: 0.005, thick: 0.008, cyc: 8, k: 3 };
  },
  cadeia(c) {
    c.T = 12;
    c.spine = { base: 0, baseCyc: 1, curv: 0.25, k: 0.8, cyc: 1, env0: 1, gust: false, free: true };
    c.tilt = { amp: 0.1, cyc: 1, persp: 3.5 };
    c.glint = 0.4;
  },
  plano(c) {
    c.T = 8;
    c.ripple = { amp: 0.02, m: 8, cyc: 2, edge: 0.12, alongS: false };
    c.breathe = { amp: 0.01, cyc: 1, lobe: 0, rad: 0 };
    c.blobs = { amp: 0.18, cyc: 2, mode: 0, wave: 1 };
    c.tilt = { amp: 0.05, cyc: 1, persp: 3.5 };
  },
  corte(c) {
    c.T = 10;
    c.breathe = { amp: 0.012, cyc: 1, lobe: 0, rad: 0 };
    c.tilt = { amp: 0.08, cyc: 1, persp: 3.5 };
  },
  estrela(c, sp) {
    c.T = 14;
    c.swirl = { amp: 0.07, m: 1, cyc: 1, g0: 0.1 };
    c.bend = { K: 0.55, k: 1.8, cyc: 1, m: 1, g0: 0.0, stiff: 0.5, noise: 0.25, flexT: 0.06 };
    c.ripple = { amp: 0.004, m: 15, cyc: 2, edge: 0.02, alongS: false };
    c.breathe = { amp: 0.008, cyc: 1, lobe: 0, rad: 0 };
    c.cilia = { amp: 0.004, thick: 0.007, cyc: 8, k: 3 };
    if (/asteridae/.test(sp.id)) { c.bend.K = 0.3; c.swirl.amp = 0.04; }
  },
  cesta(c) {
    c.T = 12;
    c.bend = { K: 0.8, k: 3, cyc: 1, m: 1, g0: 0.08, stiff: 0.25, noise: 0.4, flexT: 0.05 };
    c.swirl = { amp: 0.05, m: 1, cyc: 1, g0: 0.1 };
    c.cilia = { amp: 0.004, thick: 0.007, cyc: 8, k: 3 };
  },
  ourico(c) {
    c.T = 10;
    c.swirl = { amp: 0.05, m: 3, cyc: 2, g0: 0.0 };
    c.bend = { K: 0.8, k: 4, cyc: 2, m: 0, g0: 0.02, stiff: 0.15, noise: 0.9, flexT: 0.03 };
    c.retract = { amp: 0.25, cyc: 1, g0: 0.25, len: 0.3 };
    c.tilt = { amp: 0.05, cyc: 1, persp: 3.5 };
  },
  espinho(c) {
    c.T = 10;
    c.spine = { base: 0.07, baseCyc: 1, curv: 0.0, k: 1, cyc: 1, env0: 1, gust: false };
    c.tilt = { amp: 0.06, cyc: 1, persp: 3.5 };
    c.glint = 0.22;
  },
  concha(c, sp) {
    c.T = 14;
    c.rock = { amp: 0.045, cyc: 1 };
    c.tilt = { amp: 0.1, cyc: 1, persp: 3.5 };
    c.twist = { amp: 0.22, cyc: 1 };
    c.cilia = { amp: 0.005, thick: 0.007, cyc: 8, k: 3 };
    c.breathe = { amp: 0.004, cyc: 1, lobe: 0, rad: 0 };
    c.glint = 0.16;
  },
};

// --------------------------------------------------------------------------

export function buildConfig(sp) {
  const c = Z();
  const fn = PROFILES[sp.profile] || PROFILES.radiolario;
  fn(c, sp);
  const p = sp.p || {};
  if (p.spin != null) c.world.spin *= p.spin;
  if (p.tilt != null) c.tilt.amp *= p.tilt;
  if (p.cilia != null) c.cilia.amp = (c.cilia.amp || 0.005) * p.cilia;
  if (p.breathe != null) c.breathe.amp = (c.breathe.amp || 0.008) * p.breathe;
  if (p.lobes != null) { c.breathe.lobe = Math.max(c.breathe.lobe, 0.014) * p.lobes; c.breathe.rad = 1.0; }
  if (p.bend != null) c.bend.K *= p.bend;
  if (p.retract != null) c.retract.amp *= p.retract;
  if (p.split != null) c.split = { amp: 0.035 * p.split, cyc: 1 };
  // sem blobs detectados, desliga a camada; sem espirais, idem
  if (!sp.blobs || !sp.blobs.length) c.blobs.amp = 0;
  if (!sp.twist || !sp.twist.length) c.twist.amp = 0;
  if (!sp.spine) c.spine = { ...c.spine, base: 0, curv: 0 };
  // pivô do balanço
  c.pivot = sp.pivot || sp.base || null;
  if (!c.pivot) c.rock.amp = 0;
  return c;
}

export class Rig {
  constructor(sp, seed = 1) {
    this.sp = sp;
    this.cfg = buildConfig(sp);
    const rnd = mulberry32(hashStr(sp.id) ^ seed);
    this.rnd = rnd;
    const nc = sp.comps.length;
    this.compPh = Array.from({ length: 8 }, () => rnd() * TAU);
    this.psi0 = Array.from({ length: 8 }, () => rnd() * TAU);
    const symOk = sp.sym.strength > 0.06;
    this.symN = symOk ? sp.sym.n : 0;
    // fases das células: aleatórias ou em onda ao redor do centro
    const c0 = sp.center;
    this.blobs = new Float32Array(96);
    (sp.blobs || []).slice(0, 24).forEach((b, i) => {
      const ang = Math.atan2(b[1] - c0[1], b[0] - c0[0]);
      const ph = this.cfg.blobs.wave ? ang * this.cfg.blobs.wave : rnd() * TAU;
      this.blobs.set([b[0], b[1], Math.max(b[2] * 1.15, 4), ph], i * 4);
    });
    this.nBlobs = Math.min(24, (sp.blobs || []).length);
    this.twist = new Float32Array(16);
    (sp.twist || []).slice(0, 4).forEach((t, i) => this.twist.set(t, i * 4));
    this.nTwist = Math.min(4, (sp.twist || []).length);
    // esqueleto em repouso
    if (sp.spine) {
      const P = sp.spine.pts;
      this.sp0 = new Float32Array(64);
      P.forEach((q, i) => this.sp0.set(q, i * 2));
      this.segL = []; this.segA = [];
      for (let i = 0; i < 31; i++) {
        const dx = P[i + 1][0] - P[i][0], dy = P[i + 1][1] - P[i][1];
        this.segL.push(Math.hypot(dx, dy)); this.segA.push(Math.atan2(dy, dx));
      }
    }
    this.compC = new Float32Array(16);
    this.compRc = new Float32Array(8);
    sp.comps.forEach((cc, i) => { this.compC.set(cc.c, i * 2); this.compRc[i] = cc.rc; });
    this.nComp = nc;
    this.U = {
      compM: new Float32Array(72), compN: new Float32Array(24), spine: new Float32Array(128),
    };
  }

  // calcula os uniforms dependentes do tempo; ph em [0,1)
  frame(ph) {
    const c = this.cfg, sp = this.sp, U = this.U, R = sp.R;
    // homografias por componente
    for (let k = 0; k < 8; k++) {
      const o = k * 9;
      if (k >= this.nComp) { U.compM.set([1, 0, 0, 0, 1, 0, 0, 0, 1], o); U.compN.set([0, 0, 1], k * 3); continue; }
      const cc = sp.comps[k].c;
      const off = this.compPh[k];
      // inclinação com precessão: o plano bambeia como uma moeda
      const psi = this.psi0[k] + TAU * c.tilt.cyc * ph;
      const tau = c.tilt.amp * (0.78 + 0.22 * Math.sin(TAU * 2 * ph + off));
      const ax = Math.cos(psi), ay = Math.sin(psi);
      const cs = Math.cos(tau), sn = Math.sin(tau), C = 1 - cs;
      const r00 = cs + ax * ax * C, r01 = ax * ay * C, r02 = ay * sn;
      const r10 = ay * ax * C, r11 = cs + ay * ay * C, r12 = -ax * sn;
      const r20 = -ay * sn, r21 = ax * sn, r22 = cs;
      const f = c.tilt.persp * R;
      // H = T(c) * [[r00 r01 0][r10 r11 0][-r20/f -r21/f 1]] * T(-c)
      let a = r00, b = r01, d = r10, e = r11, g = -r20 / f, h = -r21 / f;
      // em linhas: [a b tx; d e ty; g h 1] com T(-c)
      let tx = -(a * cc[0] + b * cc[1]), ty = -(d * cc[0] + e * cc[1]), tw = 1 - (g * cc[0] + h * cc[1]);
      // multiplica por T(c) à esquerda: linha0 += cx*linha2, linha1 += cy*linha2
      let m = [a + cc[0] * g, b + cc[0] * h, tx + cc[0] * tw,
               d + cc[1] * g, e + cc[1] * h, ty + cc[1] * tw,
               g, h, tw];
      // balanço rígido em torno do pivô (conchas, pedicelárias)
      if (c.rock.amp && c.pivot) {
        const rho = c.rock.amp * Math.sin(TAU * c.rock.cyc * ph + off);
        const rc_ = Math.cos(rho), rs = Math.sin(rho), px = c.pivot[0], py = c.pivot[1];
        const Rm = [rc_, -rs, px - rc_ * px + rs * py, rs, rc_, py - rs * px - rc_ * py, 0, 0, 1];
        m = mul3(Rm, m);
      }
      // separação dos pedaços de uma colônia que se divide
      if (c.split.amp && this.nComp > 1) {
        const mc = this._meanC(), dx = cc[0] - mc[0], dy = cc[1] - mc[1];
        const L = Math.hypot(dx, dy) || 1;
        const sv = c.split.amp * R * (0.5 - 0.5 * Math.cos(TAU * c.split.cyc * ph));
        m = mul3([1, 0, dx / L * sv, 0, 1, dy / L * sv, 0, 0, 1], m);
      }
      // para coluna (WebGL)
      U.compM.set([m[0], m[3], m[6], m[1], m[4], m[7], m[2], m[5], m[8]], o);
      U.compN.set([r02, r12, r22], k * 3);
    }
    // esqueleto
    U.spineOn = 0;
    if (sp.spine && (c.spine.base || c.spine.curv)) {
      U.spineOn = 1;
      const s = c.spine, P = sp.spine.pts, off = this.compPh[sp.spine.comp];
      const ang = new Float64Array(31);
      let beta = 0;
      if (!s.free) {
        beta = s.gust
          ? s.base * (0.6 * Math.sin(TAU * ph + off) + 0.28 * Math.sin(TAU * 3 * ph + off * 1.7 + 1.1) + 0.12 * Math.sin(TAU * 5 * ph + 2.3))
          : s.base * Math.sin(TAU * s.baseCyc * ph + off);
      }
      let acc = beta;
      const ds = 1 / 31;
      for (let i = 0; i < 31; i++) {
        const si = (i + 0.5) * ds;
        const env = s.env0 + (1 - s.env0) * si;
        let kap = s.curv * env * Math.sin(TAU * (s.k * si - s.cyc * ph) + off);
        if (s.gust) kap *= 0.7 + 0.3 * Math.sin(TAU * ph + off);
        acc += kap * ds * 2.0;
        ang[i] = this.segA[i] + acc;
      }
      const X = new Float64Array(32), Y = new Float64Array(32);
      X[0] = P[0][0]; Y[0] = P[0][1];
      for (let i = 0; i < 31; i++) {
        X[i + 1] = X[i] + this.segL[i] * Math.cos(ang[i]);
        Y[i + 1] = Y[i] + this.segL[i] * Math.sin(ang[i]);
      }
      const dA = (i) => {
        if (i === 0) return ang[0] - this.segA[0];
        if (i === 31) return ang[30] - this.segA[30];
        return 0.5 * (ang[i - 1] - this.segA[i - 1] + ang[i] - this.segA[i]);
      };
      let rotA = 0, mx = 0, my = 0, px0 = 0, py0 = 0;
      if (s.free) {
        // alinha (Kabsch 2D) a curva deformada à de repouso: o corpo nada no lugar
        for (let i = 0; i < 32; i++) { mx += X[i]; my += Y[i]; px0 += P[i][0]; py0 += P[i][1]; }
        mx /= 32; my /= 32; px0 /= 32; py0 /= 32;
        let sc = 0, ss = 0;
        for (let i = 0; i < 32; i++) {
          const ax_ = X[i] - mx, ay_ = Y[i] - my, bx = P[i][0] - px0, by = P[i][1] - py0;
          sc += ax_ * bx + ay_ * by; ss += ax_ * by - ay_ * bx;
        }
        rotA = Math.atan2(ss, sc);
      }
      const cr = Math.cos(rotA), sr = Math.sin(rotA);
      for (let i = 0; i < 32; i++) {
        let x = X[i], y = Y[i];
        if (s.free) { const ax_ = x - mx, ay_ = y - my; x = px0 + cr * ax_ - sr * ay_; y = py0 + sr * ax_ + cr * ay_; }
        U.spine[i * 4] = x; U.spine[i * 4 + 1] = y; U.spine[i * 4 + 2] = dA(i) + rotA; U.spine[i * 4 + 3] = 0;
      }
    }
    return U;
  }

  _meanC() {
    if (this._mc) return this._mc;
    let x = 0, y = 0, w = 0;
    this.sp.comps.forEach((c) => { x += c.c[0] * c.area; y += c.c[1] * c.area; w += c.area; });
    return (this._mc = [x / w, y / w]);
  }

  // ângulo de contração do pulso agora (para o nado no ambiente)
  pulseAt(ph) {
    const p = this.cfg.pulse;
    if (!p.amp) return 0;
    let x = (p.cyc * ph + this.compPh[0] / TAU) % 1;
    return x < 0.3 ? 0.5 - 0.5 * Math.cos(Math.PI * x / 0.3) : 0.5 + 0.5 * Math.cos(Math.PI * (x - 0.3) / 0.7);
  }
}

function mul3(A, B) { // linhas
  return [
    A[0] * B[0] + A[1] * B[3] + A[2] * B[6], A[0] * B[1] + A[1] * B[4] + A[2] * B[7], A[0] * B[2] + A[1] * B[5] + A[2] * B[8],
    A[3] * B[0] + A[4] * B[3] + A[5] * B[6], A[3] * B[1] + A[4] * B[4] + A[5] * B[7], A[3] * B[2] + A[4] * B[5] + A[5] * B[8],
    A[6] * B[0] + A[7] * B[3] + A[8] * B[6], A[6] * B[1] + A[7] * B[4] + A[8] * B[7], A[6] * B[2] + A[7] * B[5] + A[8] * B[8],
  ];
}

export function describeLayers(cfg) {
  const on = [];
  if (cfg.breathe.amp || cfg.breathe.lobe) on.push('breathe');
  if (cfg.pulse.amp) on.push('pulse');
  if (cfg.bend.K) on.push('bend');
  if (cfg.swirl.amp) on.push('swirl');
  if (cfg.cilia.amp) on.push('cilia');
  if (cfg.ripple.amp) on.push('ripple');
  if (cfg.peri.amp) on.push('peri');
  if (cfg.retract.amp) on.push('retract');
  if (cfg.blobs.amp) on.push('blobs');
  if (cfg.twist.amp) on.push('twist');
  if (cfg.spine.base || cfg.spine.curv) on.push('spine');
  if (cfg.tilt.amp || cfg.rock.amp || cfg.split.amp) on.push('rigid');
  return on;
}
