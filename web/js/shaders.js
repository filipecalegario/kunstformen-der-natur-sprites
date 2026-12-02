// Shaders do motor de deformação.
//
// A malha de cada exemplar é uma grade (passo S px) recortada pela forma. Cada
// vértice carrega os campos geométricos calculados em tools/build_assets.py e o
// shader de vértice soma camadas de deslocamento analíticas, todas periódicas
// no ciclo do exemplar (uPhase em [0,1)), para que o laço feche sem emenda.
//
// Ordem: deformações locais no referencial de repouso -> esqueleto (vermes,
// pedúnculos) -> homografia rígida por componente (inclinação 3D, balanço,
// separação) -> transformação de mundo.

export const SPRITE_VS = /* glsl */ `#version 300 es
precision highp float;
layout(location=0) in vec4 a0; // rest.xy (px), g (R), thick (R)
layout(location=1) in vec4 a1; // theta (rad), s, comp, width (R)
layout(location=2) in vec4 a2; // tangente.xy, normal da borda.xy

const float TAU = 6.28318530718;

uniform float uPhase;
uniform float uR;
uniform vec2  uSize;
uniform mat3  uWorld;
uniform vec2  uCompC[8];
uniform float uCompRc[8];
uniform float uCompPh[8];
uniform mat3  uCompM[8];
uniform vec3  uCompN[8];
uniform vec2  uSym;          // n, fase
uniform vec4  uBreathe;      // amp, ciclos, amp dos lobos, raio (R; 0 = núcleo)
uniform vec4  uPulse;        // amp, ciclos, atraso (ciclos por R de g), amp dos lobos
uniform vec4  uBend;         // K (1/R), k (rad/R), ciclos, m (metacronia)
uniform vec4  uBend2;        // gInício, rigidez dos grossos, ruído de fase, espessura flexível
uniform vec4  uSwirl;        // amp (rad), m, ciclos, gInício
uniform vec4  uCilia;        // amp (R), espessura máx (R), ciclos, ondas por R
uniform vec4  uRipple;       // amp (R), m, ciclos, faixa da borda (R)
uniform vec4  uPeri;         // amp, ondas, ciclos, modo (0 g, 1 s)
uniform vec4  uRetract;      // amp, ciclos, gInício, comprimento (R)
uniform vec4  uBlobP;        // amp, ciclos, n, modo (0 incha, 1 deriva)
uniform vec4  uBlobs[24];    // x, y, r, fase
uniform vec4  uTwistP;       // amp (rad), ciclos, n
uniform vec4  uTwist[4];     // x, y, r, sentido
uniform int   uRippleS;      // 1: a onda da borda corre ao longo de s
uniform int   uSpineOn;
uniform int   uSpineComp;
uniform vec4  uSpine[32];    // x, y, delta-ângulo (deformado)
uniform vec2  uSpine0[32];   // x, y (repouso)
uniform float uLayerMask;    // bits para isolar camadas no inspetor

out vec2 vUV;
out float vShade;
out vec3 vN;
out vec2 vLocal;
out float vField;
uniform int uFieldView;

float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453123); }
float vnoise(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  vec2 u = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash(i), hash(i + vec2(1, 0)), u.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), u.x), u.y);
}
vec2 rot(vec2 v, float a) { float c = cos(a), s = sin(a); return vec2(c * v.x - s * v.y, s * v.x + c * v.y); }
bool on(int bit) { return mod(floor(uLayerMask / exp2(float(bit))), 2.0) > 0.5; }

// contração rápida (30% do ciclo), relaxamento lento; derivadas nulas nos extremos
float pulseWave(float ph) {
  ph = fract(ph);
  return ph < 0.3 ? 0.5 - 0.5 * cos(3.14159265 * ph / 0.3)
                  : 0.5 + 0.5 * cos(3.14159265 * (ph - 0.3) / 0.7);
}
// recolhimento brusco (12%), pausa, reabertura lenta
float retractWave(float ph) {
  ph = fract(ph);
  if (ph < 0.12) return smoothstep(0.0, 0.12, ph);
  if (ph < 0.3) return 1.0;
  return 1.0 - smoothstep(0.3, 0.95, ph);
}

void main() {
  vec2 p = a0.xy;
  float g = a0.z, thick = a0.w;
  float th = a1.x, s = a1.y, width = a1.w;
  int ci = int(a1.z + 0.5);
  vec2 c = uCompC[ci];
  float rc = uCompRc[ci];
  float off = uCompPh[ci];
  vec2 q = p - c;
  float r = length(q);
  vec2 qd = r > 1e-3 ? q / r : vec2(0.0);
  float ang = atan(q.y, q.x);
  vec2 t = a2.xy;
  if (dot(t, t) < 0.05) t = qd;
  t = dot(t, t) > 1e-6 ? normalize(t) : vec2(1.0, 0.0);
  vec2 np = vec2(-t.y, t.x);
  vec2 nout = a2.zw;
  // flexibilidade pela meia-largura do tubo (não pela distância à borda)
  float flex = 1.0 - smoothstep(0.0, uBend2.w, width);
  float ph = uPhase;
  vec2 d = vec2(0.0);
  float shade = 0.0;

  // 0 respiração (núcleo e lobos)
  if (on(0) && (uBreathe.x != 0.0 || uBreathe.z != 0.0)) {
    float rb = uBreathe.w > 0.0 ? uBreathe.w * uR : rc;
    float w = TAU * uBreathe.y * ph + off;
    float b = uBreathe.x * sin(w) + uBreathe.z * cos(uSym.x * (ang - uSym.y)) * sin(w + 1.3);
    d += qd * min(r, rb) * b;
    shade -= 0.6 * uBreathe.x * sin(w);
  }

  // 1 pulso da umbrela, com os tentáculos atrasados ao longo de g
  if (on(1) && uPulse.x != 0.0) {
    float lob = 1.0 + uPulse.w * cos(uSym.x * (ang - uSym.y));
    float P = pulseWave(uPulse.y * ph + off / TAU - uPulse.z * g) * uPulse.x * lob;
    float P0 = pulseWave(uPulse.y * ph + off / TAU) * uPulse.x * lob;
    float dr = r <= rc ? -P0 * r * r / max(rc, 1.0) : -P * rc;
    d += qd * dr;
    shade += P0 * (1.0 - smoothstep(0.2 * rc, 1.2 * rc, r)) * 1.6;
  }

  // 2 flexão de membros. A curvatura é uma onda viajante ao longo do membro;
  //   o ângulo acumulado até o ponto (integral da curvatura) gira o ponto em
  //   torno da raiz do seu membro. Assim um braço enrolado se move inteiro,
  //   sem se desfazer; a alavanca longa é compensada para não rasgar a malha.
  if (on(2) && uBend.x != 0.0) {
    float u = max(g - uBend2.x, 0.0);
    if (u > 0.0) {
      float k = max(uBend.y, 0.3);
      float nz = uBend2.z * vnoise(p / (0.5 * uR)) * TAU;
      float c0 = -TAU * uBend.z * ph + uBend.w * th + nz + off;
      float K = uBend.x * mix(uBend2.y, 1.0, flex);
      float al = K * (cos(c0) - cos(k * u + c0)) / k;
      vec2 root;
      if (ci == uSpineComp) {
        float fi = clamp(s, 0.0, 1.0) * 31.0;
        int i0 = int(floor(fi)); int i1 = min(i0 + 1, 31);
        root = mix(uSpine0[i0], uSpine0[i1], fi - float(i0));
      } else {
        root = c + vec2(cos(th), sin(th)) * rc;
      }
      vec2 x = p - root;
      float lever = length(x) / uR;
      al /= 1.0 + 0.9 * lever;
      d += rot(x, al) - x;
    }
  }

  // 3 redemoinho: membros inteiros varrem em torno do centro
  if (on(3) && uSwirl.x != 0.0) {
    float w = smoothstep(uSwirl.w, uSwirl.w + 0.6, g);
    float a = uSwirl.x * w * sin(TAU * uSwirl.z * ph - uSwirl.y * th + off);
    vec2 qq = q + d;
    d += rot(qq, a) - qq;
  }

  // 4 cílios, axópodes, cerdas: tremor fino só nas estruturas finíssimas
  if (on(4) && uCilia.x != 0.0) {
    float fl = 1.0 - smoothstep(0.0, uCilia.y, width);
    float w = fl * smoothstep(0.0, 0.08, g);
    float nz = vnoise(p / (0.05 * uR)) * TAU;
    d += np * uCilia.x * uR * w * sin(TAU * uCilia.z * ph - uCilia.w * g * TAU + nz + off);
  }

  // 5 ondulação da borda (policlados, mantos, lapelas)
  if (on(5) && uRipple.x != 0.0) {
    float e = 1.0 - smoothstep(0.0, uRipple.w, thick);
    float coord = uRippleS == 1 ? s * TAU : ang;
    d += nout * uRipple.x * uR * e * sin(uRipple.y * coord - TAU * uRipple.z * ph + off);
  }

  // 6 peristalse: o tubo incha e afina em onda
  if (on(6) && uPeri.x != 0.0) {
    float coord = uPeri.w > 0.5 ? s : g;
    float bulge = sin(TAU * (uPeri.y * coord - uPeri.z * ph) + off);
    d += nout * uPeri.x * max(width - thick, 0.0) * uR * bulge;
    shade -= 0.25 * bulge * uPeri.x * 4.0 * (1.0 - smoothstep(0.0, width + 0.001, thick));
  }

  // 7 recolhimento dos lofóforos / pés ambulacrários: a parte distal encolhe
  //   em direção à raiz do seu membro (escala, nunca dobra). A fase depende
  //   do ponto de inserção, constante ao longo de cada zooide.
  if (on(7) && uRetract.x != 0.0) {
    vec2 root;
    float key;
    if (ci == uSpineComp) {
      float fi = clamp(s, 0.0, 1.0) * 31.0;
      int i0 = int(floor(fi)); int i1 = min(i0 + 1, 31);
      root = mix(uSpine0[i0], uSpine0[i1], fi - float(i0));
      key = s * 3.7;
    } else {
      root = c + vec2(cos(th), sin(th)) * rc;
      key = th / TAU * 2.3;
    }
    float rr = retractWave(uRetract.y * ph + 0.5 + 0.45 * sin(TAU * key) + off / TAU);
    float f = uRetract.x * rr * smoothstep(uRetract.z, uRetract.z + uRetract.w, g);
    d -= (p - root) * f;
  }

  // 8 células, zooides, sifões: cada um pulsa com fase própria
  if (on(8) && uBlobP.z > 0.0) {
    for (int i = 0; i < 24; i++) {
      if (float(i) >= uBlobP.z) break;
      vec4 b = uBlobs[i];
      vec2 qb = p - b.xy;
      float w = exp(-dot(qb, qb) / (b.z * b.z));
      float sn = sin(TAU * uBlobP.y * ph + b.w + off);
      if (uBlobP.w < 0.5) {
        d += qb * uBlobP.x * sn * w;
        shade -= 0.5 * uBlobP.x * sn * w;
      } else {
        float cs = cos(TAU * uBlobP.y * ph + b.w * 1.7 + off);
        d += vec2(sn, cs) * uBlobP.x * b.z * w;
      }
    }
  }

  // 9 espirais do lofóforo giram (sentidos opostos)
  if (on(9) && uTwistP.z > 0.0) {
    for (int i = 0; i < 4; i++) {
      if (float(i) >= uTwistP.z) break;
      vec4 tw = uTwist[i];
      vec2 qb = p + d - tw.xy;
      float w = exp(-dot(qb, qb) / (tw.z * tw.z));
      float a = uTwistP.x * tw.w * sin(TAU * uTwistP.y * ph + off) * w;
      d += rot(qb, a) - qb;
    }
  }

  vec2 pos = p + d;

  // 10 esqueleto: o corpo segue a curva deformada, preservando largura
  if (on(10) && uSpineOn == 1 && ci == uSpineComp) {
    float fi = clamp(s, 0.0, 1.0) * 31.0;
    int i0 = int(floor(fi));
    int i1 = min(i0 + 1, 31);
    float f = fi - float(i0);
    vec2 P = mix(uSpine[i0].xy, uSpine[i1].xy, f);
    vec2 P0 = mix(uSpine0[i0], uSpine0[i1], f);
    float da = mix(uSpine[i0].z, uSpine[i1].z, f);
    pos = P + rot(pos - P0, da);
  }

  // homografia rígida do componente (inclinação 3D, balanço, separação)
  vec3 h = uCompM[ci] * vec3(pos, 1.0);
  pos = h.xy / h.z;

  vec3 cl = uWorld * vec3(pos, 1.0);
  gl_Position = vec4(cl.xy, 0.0, 1.0);
  vUV = p / uSize;
  vShade = shade;
  vN = uCompN[ci];
  vLocal = (p - c) / uR;
  vField = uFieldView == 1 ? clamp(g / 1.5, 0.0, 1.0) :
           uFieldView == 2 ? fract(th / TAU) :
           uFieldView == 3 ? s :
           uFieldView == 4 ? clamp(thick * 8.0, 0.0, 1.0) :
           uFieldView == 5 ? flex : 0.0;
}
`;

export const SPRITE_FS = /* glsl */ `#version 300 es
precision highp float;
in vec2 vUV;
in float vShade;
in vec3 vN;
in vec2 vLocal;
in float vField;
uniform sampler2D uTex;
uniform float uLod;
uniform vec3  uFog;
uniform float uFogAmt;
uniform float uAlpha;
uniform vec4  uGlint;     // intensidade, -, largura, -
uniform vec2  uLight;     // direção da luz no plano
uniform float uTiltShade;
uniform vec3  uTint;      // multiplicador de cor do ambiente
uniform vec3  uCaustic;   // amp, escala, tempo
uniform vec2  uWorldPos;  // para a cáustica em espaço de tela
uniform int   uDebug;     // 1 dobras, 2 campos, 3 fio
uniform int   uFlip;
out vec4 o;

vec3 turbo(float x) {
  x = clamp(x, 0.0, 1.0);
  vec4 kr = vec4(0.13572138, 4.61539260, -42.66032258, 132.13108234);
  vec4 kg = vec4(0.09140261, 2.19418839, 4.84296658, -14.18503333);
  vec4 kb = vec4(0.10667330, 12.64194608, -60.58204836, 110.36276771);
  vec2 kr2 = vec2(-152.94239396, 59.28637943), kg2 = vec2(4.27729857, 2.82956604), kb2 = vec2(-89.90310912, 27.34824973);
  vec4 v4 = vec4(1.0, x, x * x, x * x * x); vec2 v2 = v4.zw * v4.z;
  return vec3(dot(v4, kr) + dot(v2, kr2), dot(v4, kg) + dot(v2, kg2), dot(v4, kb) + dot(v2, kb2));
}

void main() {
  if (uDebug == 3) { o = vec4(0.2, 1.0, 0.6, 1.0) * 0.22; return; }
  vec4 c = texture(uTex, vUV, uLod);
  if (c.a < 0.004) discard;
  vec3 col = c.rgb;
  vec3 straight = col / c.a;
  float lum = dot(straight, vec3(0.299, 0.587, 0.114));

  // luz da inclinação: o lado que se volta para a luz clareia
  float lam = 1.0 + uTiltShade * dot(vN.xy, uLight) - uTiltShade * 0.5 * (1.0 - vN.z);
  col *= lam;
  // contração escurece e satura um pouco (tecido mais denso)
  col *= clamp(1.0 - 0.22 * vShade, 0.6, 1.25);
  // brilho especular da sílica / quitina: faixa que corre com a inclinação
  if (uGlint.x > 0.0) {
    vec2 ld = normalize(uLight + vN.xy * 2.5);
    float proj = dot(vLocal, ld);
    float band = exp(-pow((proj - (vN.x * 3.0 + vN.y * 2.0)) / uGlint.z, 2.0));
    col += c.a * band * uGlint.x * pow(lum, 2.5) * vec3(1.0, 0.97, 0.9);
  }
  col *= uTint;
  if (uCaustic.x > 0.0) {
    vec2 sp = gl_FragCoord.xy * uCaustic.y;
    float tt = uCaustic.z;
    float k = sin(sp.x * 1.7 + tt + sin(sp.y * 1.3 - tt * 0.7) * 1.8) * sin(sp.y * 1.9 - tt * 0.8 + sin(sp.x * 1.1 + tt * 0.5) * 1.6);
    col *= 1.0 + uCaustic.x * pow(max(k, 0.0), 3.0);
  }
  col = mix(col, uFog * c.a, uFogAmt);
  o = vec4(col, c.a) * uAlpha;
  if (uDebug == 1) {
    bool flipped = uFlip == 1 ? gl_FrontFacing : !gl_FrontFacing;
    if (flipped) o = vec4(1.0, 0.0, 0.1, 1.0);
  }
  if (uDebug == 2) o = vec4(turbo(vField) * max(c.a, 0.35), max(c.a, 0.35));
}
`;

// Fundo dos ambientes: gradiente, raios de luz, cáustica, chão.
export const BG_VS = /* glsl */ `#version 300 es
layout(location=0) in vec2 a;
out vec2 vP;
void main() { vP = a * 0.5 + 0.5; gl_Position = vec4(a, 0.0, 1.0); }
`;

export const BG_FS = /* glsl */ `#version 300 es
precision highp float;
in vec2 vP;
uniform float uTime;
uniform vec2 uRes;
uniform vec3 uTop, uMid, uBot, uFloorA, uFloorB, uRayCol;
uniform float uFloorY;     // 0..1 (fração da altura, de baixo)
uniform float uRays, uCaus, uGrain, uVignette;
uniform int uKind;         // 0 água aberta, 1 bentos, 2 água doce, 3 bosque, 4 papel, 5 neutro
out vec4 o;

float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float noise(vec2 p) {
  vec2 i = floor(p), f = fract(p); vec2 u = f * f * (3. - 2. * f);
  return mix(mix(hash(i), hash(i + vec2(1, 0)), u.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), u.x), u.y);
}
float fbm(vec2 p) { float a = 0.5, s = 0.; for (int i = 0; i < 5; i++) { s += a * noise(p); p *= 2.03; a *= 0.5; } return s; }

void main() {
  vec2 uv = vP;
  float asp = uRes.x / uRes.y;
  vec3 col;
  if (uKind == 4) {
    // papel de prancha: creme, fibras e manchas de foxing muito leves
    float f = fbm(uv * vec2(asp, 1.) * 6.0) * 0.6 + fbm(uv * vec2(asp, 1.) * 40.0) * 0.4;
    col = mix(vec3(0.925, 0.89, 0.81), vec3(0.965, 0.945, 0.885), f);
    float fox = smoothstep(0.72, 0.9, fbm(uv * vec2(asp, 1.) * 3.0 + 7.3));
    col = mix(col, vec3(0.86, 0.78, 0.62), fox * 0.18);
    vec2 q = uv - 0.5; col *= 1.0 - dot(q, q) * 0.35;
    o = vec4(col, 1.0); return;
  }
  if (uKind == 5) {
    vec2 q = uv - 0.5;
    col = mix(vec3(0.12, 0.13, 0.15), vec3(0.06, 0.065, 0.075), dot(q, q) * 2.2);
    col += (hash(uv * uRes + uTime) - 0.5) * 0.012;
    o = vec4(col, 1.0); return;
  }
  float y = uv.y;
  col = y > 0.5 ? mix(uMid, uTop, smoothstep(0.5, 1.0, y)) : mix(uBot, uMid, smoothstep(0.0, 0.5, y));
  // raios de luz vindos de cima, oscilando
  if (uRays > 0.) {
    float x = (uv.x - 0.5) * asp + (1.0 - y) * 0.35;
    float r = 0.0;
    for (int i = 0; i < 4; i++) {
      float fi = float(i);
      r += pow(max(0., sin(x * (3.0 + fi * 1.7) + uTime * (0.07 + fi * 0.03) + fi * 2.1)), 12.0) * (0.6 - fi * 0.1);
    }
    col += uRayCol * r * uRays * smoothstep(0.0, 1.0, y) * (0.4 + 0.6 * fbm(vec2(x * 2.0, uTime * 0.05)));
  }
  // cáustica perto da superfície
  if (uCaus > 0.) {
    vec2 sp = vec2(uv.x * asp, uv.y) * 9.0;
    float k = sin(sp.x + uTime * 0.6 + sin(sp.y * 1.3 - uTime * 0.4) * 1.7) * sin(sp.y * 1.4 - uTime * 0.5 + sin(sp.x * 0.9 + uTime * 0.3) * 1.5);
    col += uRayCol * pow(max(k, 0.), 4.0) * uCaus * smoothstep(0.55, 1.0, y);
  }
  // chão em perspectiva
  if (uFloorY > 0.) {
    float horizon = uFloorY;
    if (y < horizon) {
      float depth = (horizon - y) / horizon;           // 0 no horizonte, 1 na frente
      vec2 fp = vec2((uv.x - 0.5) * asp / (0.15 + depth), 1.0 / (0.08 + depth));
      float n = fbm(fp * 3.0) * 0.7 + fbm(fp * 17.0) * 0.3;
      vec3 fc = mix(uFloorA, uFloorB, n);
      if (uKind == 1 || uKind == 2) {
        // cáustica no fundo
        vec2 cp = fp * 1.2;
        float k = sin(cp.x * 2.0 + uTime * 0.7 + sin(cp.y * 2.3 - uTime * 0.5) * 1.5) * sin(cp.y * 2.1 - uTime * 0.6 + sin(cp.x * 1.7 + uTime * 0.4) * 1.4);
        fc += uRayCol * pow(max(k, 0.), 5.0) * 0.35 * depth;
      }
      float blend = smoothstep(0.0, 0.08, depth);
      col = mix(col, fc, blend * (0.35 + 0.65 * depth));
    }
  }
  vec2 q = uv - 0.5;
  col *= 1.0 - dot(q * vec2(asp * 0.8, 1.0), q * vec2(asp * 0.8, 1.0)) * uVignette;
  col += (hash(uv * uRes + fract(uTime)) - 0.5) * uGrain;
  o = vec4(col, 1.0);
}
`;

// Partículas: neve marinha, esporos, poeira.
export const PT_VS = /* glsl */ `#version 300 es
layout(location=0) in vec4 a; // x, y (0..1), z (profundidade), semente
uniform float uTime;
uniform vec2 uRes;
uniform vec2 uDrift;
uniform float uSize;
out float vA;
out float vZ;
void main() {
  float z = a.z;
  vec2 p = a.xy + uDrift * uTime * (0.4 + 0.6 * (1.0 - z)) + vec2(sin(uTime * 0.3 + a.w * 40.0), cos(uTime * 0.23 + a.w * 31.0)) * 0.004;
  p = fract(p);
  gl_Position = vec4(p * 2.0 - 1.0, 0.0, 1.0);
  gl_PointSize = uSize * mix(2.6, 0.8, z) * (uRes.y / 1000.0);
  vA = mix(0.55, 0.15, z) * (0.6 + 0.4 * sin(uTime * 0.8 + a.w * 60.0));
  vZ = z;
}
`;

export const PT_FS = /* glsl */ `#version 300 es
precision highp float;
in float vA;
in float vZ;
uniform vec3 uCol;
out vec4 o;
void main() {
  vec2 d = gl_PointCoord - 0.5;
  float r = dot(d, d) * 4.0;
  float a = exp(-r * 3.0) * vA;
  o = vec4(uCol * a, a);
}
`;
