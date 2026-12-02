// Idiomas da interface: inglês (padrão) e português do Brasil.
// Textos fixos da página usam data-i18n (conteúdo), data-i18n-attr="atributo:chave;..." (atributos).
// Os textos de grupos e notas em português vêm de specimens.json; em inglês, de data/text.en.json.

export const LANGS = ['en', 'pt'];

const UI = {
  en: {
    'doc.title': 'Living Forms: Kunstformen der Natur in motion',
    't1': 'Living Forms',
    't2': "Ernst Haeckel's Kunstformen der Natur, deformed into life",
    'mode.ambiente': 'Habitats', 'mode.prancha': 'Plates', 'mode.exemplar': 'Specimen',
    'aria.modes': 'Modes', 'aria.stage': 'Animated scene', 'aria.lang': 'Language',
    'aria.habitat': 'Habitat', 'aria.plates': 'Choose a plate', 'aria.plate': 'Plate',
    'aria.prev': 'Previous plate', 'aria.next': 'Next plate',
    'aria.gallery': 'All specimens', 'aria.panel': 'About the specimen', 'aria.search': 'Search',
    'aria.scrub': 'Position in the loop',
    'repopulate': 'New inhabitants',
    'search': 'Search by name or group',
    'h.time': 'Time', 'h.layers': 'Motion layers', 'h.inside': 'Look inside', 'h.export': 'Export',
    'pause': 'Pause', 'play': 'Play', 'speed': 'Speed',
    'wire': 'Mesh', 'folds': 'Folds (inverted triangles in red)', 'field': 'Field',
    'field.0': 'none', 'field.1': 'geodesic distance to the root', 'field.2': 'angle where the limb starts',
    'field.3': 'position along the skeleton', 'field.4': 'thickness', 'field.5': 'flexibility',
    'frames': 'Frames', 'cell': 'Cell', 'export': 'Download sprite sheet',
    'credit': 'Drawings by Ernst Haeckel (published 1899 to 1904, public domain). Alpha channels by <a href="https://draves.org/pix/kdn/">Scott Draves</a>, CC BY-SA. Animation derived under the same license.',
    'plate.no': (n) => `Plate ${n}`,
    'plate.page': (p, n) => `${p} of ${n}`,
    'fig': (n) => `Fig. ${n}`,
    'fact.motion': 'motion', 'fact.habitat': 'habitat', 'fact.sym': 'symmetry', 'fact.parts': 'parts', 'fact.loop': 'loop',
    'sym.n': (n) => `${n}-fold`, 'sym.none': 'irregular',
    'parts.one': 'one body', 'parts.n': (n) => `${n} bodies`,
    'mesh': (v, t) => `${v} vertices, ${t} triangles`,
    'rendering': 'Rendering frames…',
    'downloaded': (f, c, r, s) => `Downloaded: ${f} frames in ${c}×${r}, ${s} s loop.`,
    hab: {
      pelagico: ['Open sea', 'radiolarians, jellyfish, siphonophores, diatoms', 'open sea'],
      bentos: ['Seabed', 'sea squirts, bryozoans, sea stars, brachiopods, sea slugs', 'seabed'],
      agua_doce: ['Pond', 'desmids, Pediastrum, freshwater diatoms', 'pond'],
      bosque: ['Forest floor', 'lichens and slime molds', 'forest floor'],
    },
    layers: {
      breathe: 'breathing', pulse: 'bell pulse', bend: 'limb bending', swirl: 'arm sweep',
      cilia: 'cilia and axopods', ripple: 'edge ripple', peri: 'peristalsis', retract: 'retraction',
      blobs: 'cells and zooids', twist: 'spirals', spine: 'skeleton', rigid: 'tilt and sway',
    },
    profiles: {
      radiolario: 'rigid radiolarian skeleton', radiolario_macio: 'soft-bodied radiolarian',
      colonia_radiolario: 'gelatinous colony', larva: 'ciliated larva', foraminifero: 'chambered shell',
      diatomacea: 'glass frustule', desmidia: 'rigid-walled cell', pediastrum: 'colony of cells',
      medusa: 'jellyfish: bell and tentacles', sifonoforo: 'floating colony', sifonoforo_pendente: 'hanging colony',
      ascidia: 'filter-feeding colony', ascidia_ramos: 'branching colony', briozoario: 'colony of lophophores',
      teca: 'rigid theca', teca_bracos: 'theca with arms', pedunculado: 'stalked colony',
      pedunculado_seco: 'land stalk in the wind', liquen_ereto: 'upright lichen', liquen_folhoso: 'leafy lichen',
      esporangio: 'sporangium', plasmodio: 'pulsing plasmodium', flagelado: 'flagellated cells', ameba: 'amoebae',
      lesma: 'crawling slug', verme: 'undulating worm', verme_lento: 'meandering thread', cadeia: 'chain of cells',
      plano: 'flattened body', corte: 'anatomical section', estrela: 'armed star', cesta: 'basket star',
      ourico: 'sea urchin', espinho: 'jointed spine', concha: 'bivalve shell',
    },
  },
  pt: {
    'doc.title': 'Formas vivas: Kunstformen der Natur em movimento',
    't1': 'Formas vivas',
    't2': 'as Kunstformen der Natur de Ernst Haeckel, deformadas para viver',
    'mode.ambiente': 'Ambientes', 'mode.prancha': 'Pranchas', 'mode.exemplar': 'Exemplar',
    'aria.modes': 'Modos', 'aria.stage': 'Cena animada', 'aria.lang': 'Idioma',
    'aria.habitat': 'Habitat', 'aria.plates': 'Escolher prancha', 'aria.plate': 'Prancha',
    'aria.prev': 'Prancha anterior', 'aria.next': 'Próxima prancha',
    'aria.gallery': 'Todos os exemplares', 'aria.panel': 'Sobre o exemplar', 'aria.search': 'Procurar',
    'aria.scrub': 'Posição no laço',
    'repopulate': 'Trocar os habitantes',
    'search': 'Procurar por nome ou grupo',
    'h.time': 'Tempo', 'h.layers': 'Camadas de movimento', 'h.inside': 'Ver por dentro', 'h.export': 'Exportar',
    'pause': 'Pausar', 'play': 'Tocar', 'speed': 'Velocidade',
    'wire': 'Malha', 'folds': 'Dobras (triângulos invertidos em vermelho)', 'field': 'Campo',
    'field.0': 'nenhum', 'field.1': 'distância geodésica à raiz', 'field.2': 'ângulo de origem do membro',
    'field.3': 'posição no esqueleto', 'field.4': 'espessura', 'field.5': 'flexibilidade',
    'frames': 'Quadros', 'cell': 'Célula', 'export': 'Baixar folha de sprites',
    'credit': 'Desenhos de Ernst Haeckel (publicados de 1899 a 1904, domínio público). Canais alfa de <a href="https://draves.org/pix/kdn/">Scott Draves</a>, CC BY-SA. Animação derivada sob a mesma licença.',
    'plate.no': (n) => `Prancha ${n}`,
    'plate.page': (p, n) => `${p} de ${n}`,
    'fig': (n) => `Fig. ${n}`,
    'fact.motion': 'movimento', 'fact.habitat': 'habitat', 'fact.sym': 'simetria', 'fact.parts': 'partes', 'fact.loop': 'laço',
    'sym.n': (n) => `${n} vezes`, 'sym.none': 'irregular',
    'parts.one': 'um corpo', 'parts.n': (n) => `${n} corpos`,
    'mesh': (v, t) => `${v} vértices, ${t} triângulos`,
    'rendering': 'Renderizando quadros…',
    'downloaded': (f, c, r, s) => `Baixado: ${f} quadros em ${c}×${r}, laço de ${s} s.`,
    hab: {
      pelagico: ['Mar aberto', 'radiolários, medusas, sifonóforos, diatomáceas', 'mar aberto'],
      bentos: ['Fundo do mar', 'ascídias, briozoários, estrelas, braquiópodes, lesmas-do-mar', 'fundo do mar'],
      agua_doce: ['Lagoa', 'desmídias, pediastros, diatomáceas de água doce', 'lagoa'],
      bosque: ['Chão da mata', 'líquens e mixomicetos', 'chão da mata'],
    },
    layers: {
      breathe: 'respiração', pulse: 'pulso da umbrela', bend: 'flexão dos membros', swirl: 'varredura dos braços',
      cilia: 'cílios e axópodes', ripple: 'ondulação da borda', peri: 'peristalse', retract: 'recolhimento',
      blobs: 'células e zooides', twist: 'espirais', spine: 'esqueleto', rigid: 'inclinação e balanço',
    },
    profiles: {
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
    },
  },
};

function initial() {
  const q = new URLSearchParams(location.search).get('lang');
  if (LANGS.includes(q)) return q;
  try { const s = localStorage.getItem('lang'); if (LANGS.includes(s)) return s; } catch {}
  return 'en';
}

export const i18n = {
  lang: initial(),
  en: null, // textos de grupos e notas em inglês
  pt: null, // cópia dos textos originais em português

  async load(man) {
    this.en = await (await fetch('data/text.en.json')).json();
    this.pt = { groups: {}, notes: {} };
    for (const [k, g] of Object.entries(man.groups)) this.pt.groups[k] = { nome: g.nome, desc: g.desc, taxon: g.taxon };
    for (const s of man.specimens) if (s.nota) this.pt.notes[s.id] = s.nota;
  },

  t(key, ...a) {
    const v = UI[this.lang][key] ?? UI.pt[key] ?? key;
    return typeof v === 'function' ? v(...a) : v;
  },
  hab(k) { return UI[this.lang].hab[k]; },
  layer(k) { return UI[this.lang].layers[k] || k; },
  profile(k) { return UI[this.lang].profiles[k] || k; },
  group(k) { return (this.lang === 'en' ? this.en : this.pt).groups[k]; },
  note(id) { return (this.lang === 'en' ? this.en : this.pt).notes[id]; },

  set(lang) {
    this.lang = lang;
    try { localStorage.setItem('lang', lang); } catch {}
    this.apply();
  },

  // textos fixos do HTML
  apply() {
    document.documentElement.lang = this.lang === 'en' ? 'en' : 'pt-BR';
    document.title = this.t('doc.title');
    document.querySelectorAll('[data-i18n]').forEach((el) => {
      const v = this.t(el.dataset.i18n);
      if (el.dataset.i18nHtml != null) el.innerHTML = v; else el.textContent = v;
    });
    document.querySelectorAll('[data-i18n-attr]').forEach((el) => {
      for (const pair of el.dataset.i18nAttr.split(';')) {
        const [attr, key] = pair.split(':');
        el.setAttribute(attr, this.t(key));
      }
    });
    document.querySelectorAll('.lang button').forEach((b) => b.setAttribute('aria-pressed', b.dataset.lang === this.lang));
  },
};
