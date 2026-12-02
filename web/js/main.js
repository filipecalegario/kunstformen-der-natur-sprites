// Visualizador: Ambientes, Pranchas e Exemplar.
import { createGL, M3 } from './gl.js';
import { SpriteRenderer } from './renderer.js';
import { AssetCache } from './sprite.js';
import { Rig, LAYERS, describeLayers } from './motion.js';
import { Background, Scene, HABITATS } from './world.js';
import { Plate, platesOf } from './plate.js';
import { spriteSheet, foldCheck, foldSnapshot, download } from './export.js';

const $ = (s) => document.querySelector(s);
const canvas = $('#stage');
const gl = createGL(canvas);
const rend = new SpriteRenderer(gl);
const bg = new Background(gl);
const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;

const man = await (await fetch('data/specimens.json')).json();
const byId = new Map(man.specimens.map((s) => [s.id, s]));
const cache = new AssetCache(gl, man, 'tex', 80);
const plates = platesOf(man);

const state = {
  mode: 'ambiente', habitat: 'pelagico', plate: 0, specimen: null,
  playing: true, speed: reduced ? 0.4 : 1, time: 0, layers: 0xffff,
  wire: false, folds: false, fieldView: 0, hover: null,
};
let scene = new Scene(man, cache, state.habitat, 17);
let plate = null;
let rig = null, asset = null;

// --------------------------------------------------------------------------
// tamanho

let W = 0, H = 0, DPR = 1;
function resize() {
  DPR = Math.min(window.devicePixelRatio || 1, 2);
  W = canvas.clientWidth; H = canvas.clientHeight;
  canvas.width = Math.round(W * DPR); canvas.height = Math.round(H * DPR);
  if (plate) layoutPlate();
}
addEventListener('resize', resize);
resize();

// --------------------------------------------------------------------------
// modos e rotas (#ambiente/pelagico, #prancha/3, #exemplar/<id>)

function setMode(mode, arg, push = true) {
  state.mode = mode;
  document.body.dataset.mode = mode;
  document.querySelectorAll('.modes button').forEach((b) => b.setAttribute('aria-pressed', b.dataset.mode === mode));
  if (mode === 'ambiente') {
    if (arg && HABITATS[arg] && arg !== scene.key) scene.setHabitat(arg);
    state.habitat = scene.key;
    if (!scene.populated) scene.populate(W, H);
    renderHabitats();
  } else if (mode === 'prancha') {
    if (arg != null) state.plate = Math.max(0, Math.min(plates.length - 1, +arg));
    openPlate();
  } else if (mode === 'exemplar') {
    openSpecimen(byId.get(arg) || state.specimen || man.specimens[0]);
  }
  $('#caption').hidden = true;
  if (push) {
    const h = mode === 'ambiente' ? `#ambiente/${state.habitat}` : mode === 'prancha' ? `#prancha/${state.plate + 1}` : `#exemplar/${state.specimen.id}`;
    if (location.hash !== h) history.replaceState(null, '', h);
  }
}
document.querySelectorAll('.modes button').forEach((b) => b.addEventListener('click', () => setMode(b.dataset.mode)));

function fromHash() {
  const [m, a] = location.hash.replace(/^#/, '').split('/');
  if (m === 'prancha') setMode('prancha', (+a || 1) - 1, false);
  else if (m === 'exemplar') setMode('exemplar', decodeURIComponent(a || ''), false);
  else setMode('ambiente', a, false);
}
addEventListener('hashchange', fromHash);

// --------------------------------------------------------------------------
// ambientes

function renderHabitats() {
  const box = $('.hab-list');
  box.innerHTML = '';
  for (const [k, h] of Object.entries(HABITATS)) {
    const b = document.createElement('button');
    b.className = 'hab';
    b.setAttribute('aria-pressed', k === scene.key);
    b.innerHTML = `<b>${h.nome}</b><small>${h.sub}</small>`;
    b.onclick = () => { scene.setHabitat(k); scene.populate(W, H); state.habitat = k; setMode('ambiente', k); };
    box.appendChild(b);
  }
}
$('#repopulate').onclick = () => { scene.setHabitat(scene.key); scene.populate(W, H); };

canvas.addEventListener('pointermove', (e) => {
  if (state.mode === 'ambiente') {
    const hit = scene.pick(e.clientX, e.clientY, W, H);
    state.hover = hit?.a || null;
    canvas.classList.toggle('hovering', !!hit);
    const cap = $('#caption');
    if (hit) {
      cap.hidden = false;
      const g = man.groups[hit.a.sp.group];
      cap.innerHTML = `<b>${hit.a.sp.name}</b><span>${g.nome}</span>`;
      cap.style.left = `${hit.sx}px`; cap.style.top = `${hit.sy + hit.r * 0.9}px`;
    } else cap.hidden = true;
  } else if (state.mode === 'prancha' && plate) {
    canvas.classList.toggle('hovering', !!plate.pick(e.clientX, e.clientY));
  }
});
canvas.addEventListener('click', (e) => {
  if (state.mode === 'ambiente') {
    const hit = scene.pick(e.clientX, e.clientY, W, H);
    if (hit) setMode('exemplar', hit.a.sp.id);
  } else if (state.mode === 'prancha' && plate) {
    const it = plate.pick(e.clientX, e.clientY);
    if (it) setMode('exemplar', it.sp.id);
  }
});

// --------------------------------------------------------------------------
// pranchas

const sel = $('#plate-sel');
plates.forEach((p, i) => {
  const o = document.createElement('option');
  o.value = i;
  const g = man.groups[p.group];
  o.textContent = `${i + 1}. ${g.nome}${p.pages > 1 ? ` (${p.page + 1} de ${p.pages})` : ''}`;
  sel.appendChild(o);
});
sel.onchange = () => setMode('prancha', +sel.value);
$('#plate-prev').onclick = () => setMode('prancha', (state.plate - 1 + plates.length) % plates.length);
$('#plate-next').onclick = () => setMode('prancha', (state.plate + 1) % plates.length);

function openPlate() {
  const p = plates[state.plate];
  plate = new Plate(p, cache);
  sel.value = state.plate;
  const g = man.groups[p.group];
  $('.plate-no').textContent = `Prancha ${state.plate + 1}`;
  $('.plate-name').textContent = g.nome + (p.pages > 1 ? ` (${p.page + 1})` : '');
  $('.plate-taxon').textContent = g.taxon;
  layoutPlate();
}
function layoutPlate() {
  plate.layout(W, H, Math.min(190, H * 0.22), 80);
  const figs = $('.figs');
  figs.innerHTML = '';
  for (const it of plate.items) {
    const s = document.createElement('span');
    s.textContent = `Fig. ${it.fig}`;
    s.style.left = `${it.x}px`; s.style.top = `${it.y + it.cell * 0.43}px`;
    figs.appendChild(s);
  }
}

// --------------------------------------------------------------------------
// exemplar

const thumbs = $('.thumbs');
function renderGallery(filter = '') {
  const f = filter.trim().toLowerCase();
  thumbs.innerHTML = '';
  for (const [g, info] of Object.entries(man.groups)) {
    const list = man.specimens.filter((s) => s.group === g && (!f || s.name.includes(f) || info.nome.toLowerCase().includes(f) || g.includes(f)));
    if (!list.length) continue;
    const h = document.createElement('h4');
    h.textContent = info.nome;
    const grid = document.createElement('div');
    grid.className = 'grid';
    for (const sp of list) {
      const b = document.createElement('button');
      b.style.backgroundImage = `url(assets/thumb/${sp.id}.webp)`;
      b.title = sp.name;
      b.setAttribute('aria-label', sp.name);
      b.dataset.id = sp.id;
      b.onclick = () => setMode('exemplar', sp.id);
      grid.appendChild(b);
    }
    thumbs.append(h, grid);
  }
  markCurrent();
}
function markCurrent() {
  thumbs.querySelectorAll('button').forEach((b) => b.setAttribute('aria-current', b.dataset.id === state.specimen?.id));
}
$('#filter').addEventListener('input', (e) => renderGallery(e.target.value));
renderGallery();

const PROFILE_PT = {
  radiolario: 'esqueleto rígido de radiolário', radiolario_macio: 'radiolário de pseudópodes macios',
  colonia_radiolario: 'colônia gelatinosa', larva: 'larva ciliada', foraminifero: 'concha de câmaras',
  diatomacea: 'frústula de vidro', desmidia: 'célula de parede rígida', pediastrum: 'colônia de células',
  medusa: 'medusa: umbrela e tentáculos', sifonoforo: 'colônia flutuante', sifonoforo_pendente: 'colônia pendente',
  ascidia: 'colônia filtradora', ascidia_ramos: 'colônia com ramos', briozoario: 'colônia de lofóforos',
  teca: 'teca rígida', teca_bracos: 'teca com braços', pedunculado: 'colônia em pedúnculo',
  pedunculado_seco: 'haste terrestre ao vento', liquen_ereto: 'líquen ereto', liquen_folhoso: 'líquen folhoso',
  esporangio: 'esporângio', plasmodio: 'plasmódio pulsante', flagelado: 'células flageladas', ameba: 'amebas',
  lesma: 'lesma rastejante', verme: 'verme ondulante', verme_lento: 'fio que serpenteia', cadeia: 'cadeia de células',
  plano: 'corpo achatado', corte: 'corte anatômico', estrela: 'estrela de braços', cesta: 'estrela-cesta',
  ourico: 'ouriço', espinho: 'espinho articulado', concha: 'concha bivalve',
};
const HAB_PT = { pelagico: 'mar aberto', bentos: 'fundo do mar', agua_doce: 'lagoa', bosque: 'chão da mata' };

function openSpecimen(sp) {
  state.specimen = sp;
  rig = new Rig(sp, 1);
  asset = cache.get(sp);
  state.time = 0;
  const g = man.groups[sp.group];
  $('.sp-name').textContent = sp.name;
  $('.sp-group').textContent = `${g.nome}, ${g.taxon}`;
  $('.sp-note').textContent = sp.nota || g.desc;
  const facts = [
    ['movimento', PROFILE_PT[sp.profile] || sp.profile],
    ['habitat', HAB_PT[sp.habitat]],
    ['simetria', sp.sym.strength > 0.06 ? `${sp.sym.n} vezes` : 'irregular'],
    ['partes', sp.comps.length === 1 ? 'um corpo' : `${sp.comps.length} corpos`],
    ['laço', `${rig.cfg.T} s`],
  ];
  $('.sp-facts').innerHTML = facts.map(([k, v]) => `<dt>${k}</dt><dd>${v}</dd>`).join('');
  const active = describeLayers(rig.cfg);
  $('.layers').innerHTML = '';
  LAYERS.forEach(([key, label], bit) => {
    const l = document.createElement('label');
    const on = active.includes(key);
    l.className = on ? '' : 'off';
    l.innerHTML = `<input type="checkbox" ${on ? '' : 'disabled'} ${(state.layers >> bit) & 1 ? 'checked' : ''}> ${label}`;
    l.querySelector('input').onchange = (e) => { state.layers = e.target.checked ? state.layers | (1 << bit) : state.layers & ~(1 << bit); };
    $('.layers').appendChild(l);
  });
  asset.ready.then(() => {
    $('#export-msg').textContent = `${asset.nVert} vértices, ${asset.nTri} triângulos`;
  });
  markCurrent();
  const btn = thumbs.querySelector(`button[data-id="${CSS.escape(sp.id)}"]`);
  btn?.scrollIntoView({ block: 'nearest' });
  history.replaceState(null, '', `#exemplar/${sp.id}`);
}

$('#play').onclick = () => { state.playing = !state.playing; $('#play').textContent = state.playing ? 'Pausar' : 'Tocar'; };
$('#scrub').addEventListener('input', (e) => {
  state.playing = false; $('#play').textContent = 'Tocar';
  state.time = +e.target.value * rig.cfg.T;
});
$('#speed').value = state.speed;
$('#speed').addEventListener('input', (e) => { state.speed = +e.target.value; });
$('#wire').onchange = (e) => (state.wire = e.target.checked);
$('#folds').onchange = (e) => (state.folds = e.target.checked);
$('#fieldview').onchange = (e) => (state.fieldView = +e.target.value);
$('#export').onclick = async () => {
  const b = $('#export'), msg = $('#export-msg');
  b.disabled = true; msg.textContent = 'Renderizando quadros…';
  const sp = state.specimen;
  const { canvas: atlas, meta } = await spriteSheet(man, sp, { frames: +$('#frames').value, cell: +$('#cell').value, layers: state.layers });
  download(`${sp.id}.png`, atlas);
  download(`${sp.id}.json`, JSON.stringify(meta, null, 2));
  msg.textContent = `Baixado: ${meta.frames} quadros em ${meta.cols}×${meta.rows}, laço de ${meta.loopSeconds} s.`;
  b.disabled = false;
};

addEventListener('keydown', (e) => {
  if (state.mode !== 'exemplar' || e.target.tagName === 'INPUT') return;
  const i = man.specimens.indexOf(state.specimen);
  if (e.key === 'ArrowRight' || e.key === 'ArrowDown') setMode('exemplar', man.specimens[(i + 1) % man.specimens.length].id);
  if (e.key === 'ArrowLeft' || e.key === 'ArrowUp') setMode('exemplar', man.specimens[(i - 1 + man.specimens.length) % man.specimens.length].id);
  if (e.key === ' ') { e.preventDefault(); $('#play').click(); }
});

function specimenMatrix() {
  const sp = state.specimen;
  const wide = W > 820;
  const left = wide ? 260 : 0, right = wide ? 340 : 0, top = wide ? 80 : 90, bottom = wide ? 20 : H * 0.62;
  const aw = W - left - right, ah = H - top - bottom;
  const s = Math.min(aw, ah) * 0.8 / Math.max(sp.w, sp.h);
  let m = M3.mul(M3.tr(-1, 1), M3.sc(2 / W, -2 / H));
  m = M3.mul(m, M3.tr(left + aw / 2, top + ah / 2));
  m = M3.mul(m, M3.sc(s, s));
  return M3.mul(m, M3.tr(-sp.w / 2, -sp.h / 2));
}

// --------------------------------------------------------------------------
// laço principal

let last = performance.now(), clock = 0;
function frame(now) {
  const dt = Math.min(0.05, (now - last) / 1000);
  last = now;
  clock += dt;
  gl.viewport(0, 0, canvas.width, canvas.height);
  if (state.mode === 'ambiente') {
    scene.update(dt * state.speed, clock * state.speed, W, H);
    bg.draw(scene.hab, clock, canvas.width, canvas.height);
    scene.draw(rend, clock, W, H, { speed: state.speed, hover: state.hover });
  } else if (state.mode === 'prancha') {
    bg.draw('papel', clock, canvas.width, canvas.height);
    plate?.draw(rend, clock, W, H, { speed: state.speed });
  } else if (state.mode === 'exemplar' && rig) {
    if (state.playing) state.time += dt * state.speed;
    bg.draw('neutro', clock, canvas.width, canvas.height);
    if (asset.vao) {
      const ph = (state.time / rig.cfg.T) % 1;
      if (state.playing) $('#scrub').value = ph;
      rend.begin();
      rend.draw(asset, rig, ph, specimenMatrix(), {
        layers: state.layers, wire: state.wire, debug: state.folds ? 1 : state.fieldView ? 2 : 0,
        fieldView: state.fieldView, glint: 1,
      });
    }
  }
  requestAnimationFrame(frame);
}

// gancho para scripts (bake e controle de qualidade via Playwright)
window.KDN = {
  man,
  async sheet(id, frames = 48, cell = 256, fmt = 'image/png', q = 0.92) {
    const { canvas: c, meta } = await spriteSheet(man, byId.get(id), { frames, cell });
    return { png: c.toDataURL(fmt, q), meta };
  },
  folds: (id, frames = 24, cell = 256) => foldCheck(man, byId.get(id), { frames, cell }),
  foldSnap: (id, ph, cell = 400, layers) => foldSnapshot(man, byId.get(id), ph, cell, { layers }),
};

fromHash();
requestAnimationFrame(frame);
