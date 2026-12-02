#!/usr/bin/env python3
"""
Pipeline de preparação dos exemplares.

Para cada PNG de source/ (alfa de Scott Draves sobre as pranchas de Haeckel):

  1. recorta pelo alfa, reduz em espaço pré-multiplicado (sem halo) e salva a
     textura em WebP;
  2. mede a forma: componentes conexos, centro, raio do corpo sólido, simetria
     rotacional (espectro angular), alongamento;
  3. calcula campos geométricos que guiam a deformação:
       g      distância geodésica (dentro da forma) a partir da raiz
              (núcleo do corpo, pedúnculo ou eixo do corpo);
       theta  ângulo, em volta do centro, do ponto onde cada parte se prende
              ao núcleo (dá a fase de ondas metacrônicas);
       s      parâmetro ao longo do esqueleto (para vermes e pedúnculos);
       thick  espessura local (transformada de distância): fino = flexível;
       width  meia-largura do tubo a que o ponto pertence;
       t, n   tangente do membro (gradiente de g) e normal da borda;
  4. amostra os campos numa grade de passo S (os vértices da malha) e grava um
     PNG de 3 faixas, além do manifesto web/data/specimens.json.

Uso:  uv run python tools/build_assets.py [--only <prefixo>] [--jobs N]
"""
from __future__ import annotations

import argparse
import json
import math
import os
import sys
from concurrent.futures import ProcessPoolExecutor
from pathlib import Path

import cv2
import numpy as np
from PIL import Image
from scipy import ndimage as ndi
from scipy.sparse import coo_matrix
from scipy.sparse.csgraph import dijkstra
from skimage.feature import blob_log

ROOT = Path(__file__).resolve().parent.parent
SRC = ROOT / "source"
OUT = ROOT / "web"
TEX_MAX = 768      # lado máximo da textura
PAD = 12           # margem transparente (px na textura)
S = 6              # passo da grade da malha (px na textura)
G_SCALE = 4.0      # g é guardado como g/R/G_SCALE em 16 bits
T_SCALE = 0.25     # espessura e largura guardadas como x/R/T_SCALE
SPINE_K = 32       # pontos do esqueleto


# ----------------------------------------------------------------------------
# leitura e textura

def load_rgba(path: Path) -> np.ndarray:
    im = Image.open(path)
    if im.mode == "RGBA":
        return np.asarray(im).astype(np.float32) / 255.0
    # Único caso: stephoidea-double_egg_with_blades veio sem alfa, sobre preto.
    # Fosco por luminância (o desenho é aditivo sobre o preto), depois
    # des-pré-multiplica para recuperar a cor.
    rgb8 = np.asarray(im.convert("RGB"))
    rgb = rgb8.astype(np.float32) / 255.0
    m = cv2.medianBlur(rgb8, 5).astype(np.float32).max(2) / 255.0
    a = np.clip((m - 0.11) / 0.24, 0, 1)
    a = a * a * (3 - 2 * a)
    col = np.clip(rgb / np.maximum(a[..., None], 1e-3), 0, 1)
    col[a < 1e-3] = 0
    return np.dstack([col, a])


def trim_and_scale(rgba: np.ndarray):
    a = rgba[..., 3]
    m = a > 0.04
    # ignora poeira isolada no cálculo da caixa
    lab, n = ndi.label(m)
    if n > 1:
        sizes = ndi.sum(m, lab, range(1, n + 1))
        keep = np.isin(lab, 1 + np.nonzero(sizes >= max(30, sizes.max() * 0.0005))[0])
        m = keep
    ys, xs = np.nonzero(m)
    y0, y1, x0, x1 = ys.min(), ys.max() + 1, xs.min(), xs.max() + 1
    crop = rgba[y0:y1, x0:x1].copy()
    crop[..., 3] *= 1.0  # mantém
    h, w = crop.shape[:2]
    scale = min(1.0, (TEX_MAX - 2 * PAD) / max(h, w))
    nh, nw = max(1, round(h * scale)), max(1, round(w * scale))
    pm = crop.copy()
    pm[..., :3] *= pm[..., 3:4]
    if scale < 1.0:
        pm = cv2.resize(pm, (nw, nh), interpolation=cv2.INTER_AREA)
    out = np.zeros((nh + 2 * PAD, nw + 2 * PAD, 4), np.float32)
    out[PAD:PAD + nh, PAD:PAD + nw] = pm
    a = out[..., 3]
    col = np.where(a[..., None] > 1e-4, out[..., :3] / np.maximum(a[..., None], 1e-4), 0)
    out[..., :3] = np.clip(col, 0, 1)
    # sangra a cor para os pixels transparentes (evita franjas escuras no mipmap
    # mesmo quando o navegador não pré-multiplica)
    out[..., :3] = bleed(out[..., :3], a)
    return out, scale, (x0, y0)


def bleed(rgb, a):
    m = a > 0.02
    if m.all() or not m.any():
        return rgb
    _, (iy, ix) = ndi.distance_transform_edt(~m, return_indices=True)
    filled = rgb[iy, ix]
    return np.where(m[..., None], rgb, filled)


# ----------------------------------------------------------------------------
# grafo geodésico

OFFS = [(0, 1, 1.0), (1, 0, 1.0), (1, 1, math.sqrt(2)), (1, -1, math.sqrt(2))]


def build_graph(mask: np.ndarray, a: np.ndarray, center_cost: np.ndarray | None = None):
    h, w = mask.shape
    idx = -np.ones((h, w), np.int64)
    ys, xs = np.nonzero(mask)
    idx[ys, xs] = np.arange(len(ys))
    rows, cols, wts = [], [], []
    for dy, dx, d in OFFS:
        y2, x2 = ys + dy, xs + dx
        ok = (y2 >= 0) & (y2 < h) & (x2 >= 0) & (x2 < w)
        y1o, x1o, y2o, x2o = ys[ok], xs[ok], y2[ok], x2[ok]
        nb = idx[y2o, x2o]
        ok2 = nb >= 0
        src = idx[y1o[ok2], x1o[ok2]]
        dst = nb[ok2]
        # atravessar regiões quase transparentes custa um pouco mais
        aa = 0.5 * (a[y1o[ok2], x1o[ok2]] + a[y2o[ok2], x2o[ok2]])
        wt = d * (1.0 + 1.5 * (1.0 - np.clip(aa, 0, 1)))
        if center_cost is not None:
            # caminhar perto da borda custa caro: o caminho mínimo segue o eixo medial
            wt = wt * 0.5 * (center_cost[y1o[ok2], x1o[ok2]] + center_cost[y2o[ok2], x2o[ok2]])
        rows.append(src); cols.append(dst); wts.append(wt)
    rows = np.concatenate(rows); cols = np.concatenate(cols); wts = np.concatenate(wts)
    n = len(ys)
    G = coo_matrix((np.r_[wts, wts], (np.r_[rows, cols], np.r_[cols, rows])), shape=(n, n)).tocsr()
    return G, idx, ys, xs


def multi_source(G, sources):
    dist, pred, src = dijkstra(G, directed=False, indices=sources, min_only=True,
                               return_predecessors=True)
    return dist, pred, src


def single_source(G, s):
    dist, pred = dijkstra(G, directed=False, indices=[s], return_predecessors=True)
    return dist[0], pred[0]


def trace(pred, target):
    path = [target]
    while pred[path[-1]] >= 0:
        path.append(pred[path[-1]])
    return path[::-1]


# ----------------------------------------------------------------------------
# análise

def polar_symmetry(a, lum, c, R):
    h, w = a.shape
    nang = 360
    radii = np.linspace(0.15 * R, 0.95 * R, 28)
    th = np.linspace(0, 2 * np.pi, nang, endpoint=False)
    mapx = (c[0] + radii[:, None] * np.cos(th)[None]).astype(np.float32)
    mapy = (c[1] + radii[:, None] * np.sin(th)[None]).astype(np.float32)
    sig = 0.6 * a + 0.4 * a * lum
    P = cv2.remap(sig.astype(np.float32), mapx, mapy, cv2.INTER_LINEAR, borderValue=0)
    P = P - P.mean(1, keepdims=True)
    F = np.fft.rfft(P, axis=1)
    pw = (np.abs(F) ** 2)
    wring = P.var(1) + 1e-9
    spec = (pw * (wring / wring.sum())[:, None] / (pw.sum(1, keepdims=True) + 1e-12)).sum(0)
    spec = spec[:25]
    cand = list(range(2, 25))
    best = max(cand, key=lambda k: spec[k])
    # prefere a fundamental se um divisor tiver energia comparável
    for d in range(2, best):
        if best % d == 0 and spec[d] >= 0.55 * spec[best]:
            best = d
            break
    Fsum = (F[:, best] * (wring / wring.sum())).sum()
    phase = float(-np.angle(Fsum) / best)
    strength = float(spec[best] / (spec[1:25].sum() + 1e-12))
    return int(best), phase, strength


def angular_core_radius(filled, c, Rc, thr=0.9):
    th = np.linspace(0, 2 * np.pi, 180, endpoint=False)
    rc = 0.0
    for r in np.linspace(0, Rc, 80):
        x = np.clip(np.round(c[0] + r * np.cos(th)).astype(int), 0, filled.shape[1] - 1)
        y = np.clip(np.round(c[1] + r * np.sin(th)).astype(int), 0, filled.shape[0] - 1)
        if filled[y, x].mean() >= thr:
            rc = r
        else:
            break
    return max(rc, 0.08 * Rc)


def side_band(ys, xs, side, frac=0.04):
    if side == "bottom":
        v = ys; sel = v >= v.max() - frac * (v.max() - v.min() + 1)
    elif side == "top":
        v = ys; sel = v <= v.min() + frac * (v.max() - v.min() + 1)
    elif side == "left":
        v = xs; sel = v <= v.min() + frac * (v.max() - v.min() + 1)
    else:
        v = xs; sel = v >= v.max() - frac * (v.max() - v.min() + 1)
    return np.nonzero(sel)[0]


def smooth_path(pts, K=SPINE_K):
    pts = np.asarray(pts, np.float64)
    if len(pts) < 2:
        return np.repeat(pts, K, 0), 0.0
    seg = np.linalg.norm(np.diff(pts, axis=0), axis=1)
    cum = np.r_[0, np.cumsum(seg)]
    L = cum[-1]
    t = np.linspace(0, L, K * 4)
    x = np.interp(t, cum, pts[:, 0]); y = np.interp(t, cum, pts[:, 1])
    sig = max(1.0, K * 4 / 60)
    xs = ndi.gaussian_filter1d(x, sig, mode="nearest")
    ys = ndi.gaussian_filter1d(y, sig, mode="nearest")
    xs[0], ys[0], xs[-1], ys[-1] = x[0], y[0], x[-1], y[-1]
    seg = np.hypot(np.diff(xs), np.diff(ys))
    cum = np.r_[0, np.cumsum(seg)]
    L = cum[-1]
    t = np.linspace(0, L, K)
    return np.c_[np.interp(t, cum, xs), np.interp(t, cum, ys)], float(L)


def blob_channel(rgb, a, chan):
    r, g, b = rgb[..., 0], rgb[..., 1], rgb[..., 2]
    lum = 0.299 * r + 0.587 * g + 0.114 * b
    if chan == "dark":
        x = (1 - lum)
    elif chan == "bright":
        x = lum
    elif chan == "green":
        x = np.clip(g - 0.5 * (r + b), 0, 1) * 2
    elif chan == "red":
        x = np.clip(r - 0.5 * (g + b), 0, 1) * 2
    elif chan == "yellow":
        x = np.clip(0.5 * (r + g) - b - 0.5 * np.abs(r - g), 0, 1) * 2
    else:
        x = lum
    return x * (a > 0.5)


def detect_blobs(rgb, a, cfg, R):
    h, w = a.shape
    sc = 256 / max(h, w)
    small = cv2.resize(blob_channel(rgb, a, cfg["chan"]).astype(np.float32),
                       (max(1, round(w * sc)), max(1, round(h * sc))), interpolation=cv2.INTER_AREA)
    small = cv2.GaussianBlur(small, (0, 0), 1.0)
    small = small - cv2.GaussianBlur(small, (0, 0), max(2.0, cfg["max"] * R * sc * 1.2)) * 0.6
    small = np.clip(small, 0, None)
    if small.max() <= 0:
        return []
    small /= small.max()
    Rs = R * sc
    bl = blob_log(small, min_sigma=max(0.8, cfg["min"] * Rs / 1.414), max_sigma=max(1.2, cfg["max"] * Rs / 1.414),
                  num_sigma=8, threshold=0.04, overlap=0.2)
    out = []
    for y, x, s in bl:
        resp = small[int(y), int(x)]
        out.append((float(resp), float(x / sc), float(y / sc), float(s * 1.414 / sc)))
    out.sort(key=lambda t: -t[0])
    return [[round(x, 1), round(y, 1), round(r, 1)] for _, x, y, r in out[: cfg.get("n", 16)]]


def smooth_on_grid(v, valid, comp, L, S, iters=260):
    """Difunde s sobre a grade: elimina os saltos do mapa 'ponto mais próximo
    do esqueleto' nas curvas, sem misturar partes do corpo que só se encostam
    (diferença de s grande = autocontato)."""
    v = v.copy()
    lim = max(0.1, 30.0 / max(L, 1.0))
    H, W = v.shape
    for _ in range(iters):
        acc = v.copy(); cnt = np.ones_like(v)
        for dy, dx in ((0, 1), (0, -1), (1, 0), (-1, 0)):
            sh = np.roll(np.roll(v, dy, 0), dx, 1)
            shv = np.roll(np.roll(valid, dy, 0), dx, 1)
            shc = np.roll(np.roll(comp, dy, 0), dx, 1)
            ok = valid & shv & (shc == comp) & (np.abs(sh - v) < lim)
            if dy == 1: ok[0, :] = False
            if dy == -1: ok[-1, :] = False
            if dx == 1: ok[:, 0] = False
            if dx == -1: ok[:, -1] = False
            acc += np.where(ok, sh, 0); cnt += ok
        v = np.where(valid, acc / cnt, v)
    return v


def unit_field(fx, fy, valid, sigma=2.0):
    """suaviza um campo vetorial por convolução normalizada e normaliza"""
    wgt = ndi.gaussian_filter(valid.astype(np.float32), sigma)
    sx = ndi.gaussian_filter(fx * valid, sigma) / np.maximum(wgt, 1e-6)
    sy = ndi.gaussian_filter(fy * valid, sigma) / np.maximum(wgt, 1e-6)
    n = np.hypot(sx, sy)
    ok = n > 1e-4
    return np.where(ok, sx / np.maximum(n, 1e-9), 0), np.where(ok, sy / np.maximum(n, 1e-9), 0)


CACHE = ROOT / "tools/.cache"


def anchor_kind_needs_spine(cfg):
    return cfg["anchor"].split(":")[0] in ("base", "end")


def process(job):
    sid, cfg = job
    try:
        r = _process(sid, cfg)
        CACHE.mkdir(exist_ok=True)
        (CACHE / f"{sid}.json").write_text(json.dumps(r, default=float))
        return r
    except Exception as e:  # noqa
        import traceback
        traceback.print_exc()
        return {"id": sid, "error": str(e)}


def _process(sid, cfg):
    rgba = load_rgba(SRC / f"{sid}.png")
    tex, scale, _ = trim_and_scale(rgba)
    H, W = tex.shape[:2]
    rgb, a = tex[..., :3], tex[..., 3]

    # textura e miniatura
    (OUT / "assets/tex").mkdir(parents=True, exist_ok=True)
    (OUT / "assets/thumb").mkdir(parents=True, exist_ok=True)
    (OUT / "assets/field").mkdir(parents=True, exist_ok=True)
    img = Image.fromarray((np.dstack([rgb, a]) * 255 + 0.5).astype(np.uint8), "RGBA")
    img.save(OUT / f"assets/tex/{sid}.webp", "WEBP", quality=90, method=6, alpha_quality=100)
    th = img.copy(); th.thumbnail((160, 160), Image.LANCZOS)
    th.save(OUT / f"assets/thumb/{sid}.webp", "WEBP", quality=85, method=6)

    lum = 0.299 * rgb[..., 0] + 0.587 * rgb[..., 1] + 0.114 * rgb[..., 2]
    gmask = a > 0.06                       # máscara do grafo (inclui agulhas tênues)
    bmask = a > 0.3                        # máscara do corpo para espessura
    dt = ndi.distance_transform_edt(bmask).astype(np.float32)

    # ---------------- componentes
    lab, ncomp = ndi.label(ndi.binary_dilation(gmask, iterations=2))
    lab = lab * gmask
    sizes = ndi.sum(gmask, lab, range(1, ncomp + 1)) if ncomp else np.array([])
    total = gmask.sum()
    order = np.argsort(-sizes)
    big = [int(i + 1) for i in order if sizes[i] >= 0.03 * total][:8]
    if cfg.get("merge") or not big:
        big = [int(order[0] + 1)] if len(order) else [1]
        if cfg.get("merge"):
            lab = np.where(gmask, big[0], 0)
    # anexa pedaços pequenos ao componente grande mais próximo
    bigmap = np.isin(lab, big)
    _, (iy, ix) = ndi.distance_transform_edt(~bigmap, return_indices=True)
    comp = np.where(gmask, lab[iy, ix], 0)
    comp_index = {lbl: k for k, lbl in enumerate(big)}

    G, idx, ys, xs = build_graph(gmask, a)
    Gc = None
    if anchor_kind_needs_spine(cfg):
        dtg = ndi.distance_transform_edt(gmask).astype(np.float32)
        Gc, _, _, _ = build_graph(gmask, a, center_cost=1.0 / (1.0 + dtg) ** 1.5)
    npx = len(ys)
    lut = np.zeros(int(comp.max()) + 1, np.int32)
    for lbl, k in comp_index.items():
        lut[lbl] = k
    pix_comp = lut[comp[ys, xs]]

    anchor = cfg["anchor"]
    gpix = np.full(npx, np.inf)
    theta = np.zeros(npx)
    spix = np.zeros(npx)
    comps_out = []
    spine_out = None

    for k, lbl in enumerate(big):
        sel = np.nonzero(pix_comp == k)[0]
        if len(sel) == 0:
            continue
        cm = np.zeros_like(gmask)
        cm[ys[sel], xs[sel]] = True
        rad = max(2, int(0.02 * max(H, W)))
        filled = ndi.binary_fill_holes(ndi.binary_closing(cm, iterations=rad))
        dtf = ndi.gaussian_filter(ndi.distance_transform_edt(filled).astype(np.float32), 2)
        cy, cx = np.unravel_index(np.argmax(dtf), dtf.shape)
        wts = a[ys[sel], xs[sel]]
        mc = np.array([(xs[sel] * wts).sum() / wts.sum(), (ys[sel] * wts).sum() / wts.sum()])
        d_all = np.hypot(xs[sel] - cx, ys[sel] - cy)
        Rc = float(np.percentile(d_all, 98)) + 1e-3
        c = mc if np.hypot(mc[0] - cx, mc[1] - cy) < 0.12 * Rc else np.array([cx, cy], float)
        d_all = np.hypot(xs[sel] - c[0], ys[sel] - c[1])
        Rc = float(np.percentile(d_all, 98)) + 1e-3
        # o núcleo se mede na máscara real (só levemente fechada): o fechamento
        # forte usado para achar o centro transformaria braços emaranhados em disco
        light = ndi.binary_closing(cm, iterations=3)
        rc = min(angular_core_radius(light, c, Rc, 0.85), angular_core_radius(filled, c, Rc))
        cinfo = {"c": [round(float(c[0]), 1), round(float(c[1]), 1)], "R": round(Rc, 1),
                 "rc": round(float(rc), 1), "area": int(len(sel))}

        kind = anchor.split(":")[0]
        side = anchor.split(":")[1] if ":" in anchor else None
        if kind == "end" and cfg.get("head"):
            side = cfg["head"]

        if kind == "center" or (kind != "center" and k > 0):
            src = sel[d_all <= rc]
            if len(src) == 0:
                src = sel[np.argsort(d_all)[: max(1, len(sel) // 100)]]
            dist, pred, srcid = multi_source(G, src)
            m = np.isfinite(dist[sel])
            better = sel[m][dist[sel][m] < gpix[sel][m]]
            gpix[better] = dist[better]
            sy, sx = ys[srcid[better]], xs[srcid[better]]
            theta[better] = np.arctan2(sy - c[1], sx - c[0])
            # ângulo do próprio pixel no núcleo
            core = sel[d_all <= rc]
            theta[core] = np.arctan2(ys[core] - c[1], xs[core] - c[0])
        else:
            # esqueleto: da base (ou da cabeça) até o ponto geodesicamente mais distante
            band = side_band(ys[sel], xs[sel], side or "bottom")
            bsel = sel[band]
            bc = np.array([xs[bsel].mean(), ys[bsel].mean()])
            start = bsel[np.argmin(np.hypot(xs[bsel] - bc[0], ys[bsel] - bc[1]))]
            if kind == "end":
                # varredura dupla para achar as duas pontas do corpo
                d0, _ = single_source(G, start)
                d0s = np.where(np.isfinite(d0[sel]), d0[sel], -1)
                tail = sel[np.argmax(d0s)]
                d1, p1 = single_source(Gc, tail)
                d1s = np.where(np.isfinite(d1[sel]), d1[sel], -1)
                # a cabeça é a ponta mais distante da cauda, entre as próximas do lado pedido
                cand = sel[d1s >= 0.85 * d1s.max()]
                if side in ("top", "bottom"):
                    key = ys[cand] if side == "top" else -ys[cand]
                else:
                    key = xs[cand] if side == "left" else -xs[cand]
                head = cand[np.argmin(key)]
                path = trace(p1, head)[::-1]           # cabeça -> cauda
            else:
                d0, p0 = single_source(G, start)
                d0s = np.where(np.isfinite(d0[sel]), d0[sel], -1)
                # ponta: a mais distante, ligeiramente favorecendo o eixo oposto à base
                far = sel[np.argmax(d0s)]
                _, pc = single_source(Gc, start)
                path = trace(pc, far)                  # base -> ponta (pelo eixo medial)
            path = np.asarray(path)
            pts = np.c_[xs[path], ys[path]].astype(np.float64)
            spts, L = smooth_path(pts)
            seg = np.hypot(np.diff(pts[:, 0]), np.diff(pts[:, 1]))
            cum = np.r_[0, np.cumsum(seg)]
            cum = cum / max(cum[-1], 1e-6)
            dist, pred, srcid = multi_source(G, path)
            m = np.isfinite(dist[sel])
            ok = sel[m]
            gpix[ok] = dist[ok]
            pos_in_path = {int(p): i for i, p in enumerate(path)}
            spix[ok] = cum[np.array([pos_in_path[int(s_)] for s_ in srcid[ok]])]
            theta[ok] = 0.0
            spine_out = {"mode": kind, "pts": [[round(float(x), 1), round(float(y), 1)] for x, y in spts],
                         "len": round(L, 1), "comp": k}
        comps_out.append(cinfo)

    # pixels não alcançados (pedaços soltos): herdam do vizinho alcançado + distância
    reach = np.isfinite(gpix)
    if not reach.all():
        rm = np.zeros_like(gmask)
        rm[ys[reach], xs[reach]] = True
        dd, (iy2, ix2) = ndi.distance_transform_edt(~rm, return_indices=True)
        bad = np.nonzero(~reach)[0]
        ny, nx = iy2[ys[bad], xs[bad]], ix2[ys[bad], xs[bad]]
        j = idx[ny, nx]
        gpix[bad] = gpix[j] + dd[ys[bad], xs[bad]]
        theta[bad] = theta[j]
        spix[bad] = spix[j]

    R = max(c_["R"] for c_ in comps_out)
    main = comps_out[0]

    # ---------------- mapas em resolução de textura
    gmap = np.zeros((H, W), np.float32); gmap[ys, xs] = gpix
    tmap = np.zeros((H, W), np.float32); tmap[ys, xs] = theta
    smap = np.zeros((H, W), np.float32); smap[ys, xs] = spix
    cmap_ = np.zeros((H, W), np.int32); cmap_[ys, xs] = pix_comp

    # tangente do membro = gradiente de g (suavizado dentro da forma)
    gs = ndi.gaussian_filter(gmap, 1.5)
    wv = ndi.gaussian_filter(gmask.astype(np.float32), 1.5)
    gs = gs / np.maximum(wv, 1e-6)
    gy, gx = np.gradient(gs)
    tx, ty = unit_field(gx, gy, gmask.astype(np.float32), 2.0)
    # normal da borda = -grad(dt)
    dts = ndi.gaussian_filter(dt, 1.5)
    dy_, dx_ = np.gradient(dts)
    nx_, ny_ = unit_field(-dx_, -dy_, (a > 0.02).astype(np.float32), 2.5)
    width = ndi.grey_dilation(dt, size=(max(3, int(0.06 * R)) | 1, max(3, int(0.06 * R)) | 1))

    # ---------------- amostragem na grade
    gw, gh = (W - 1) // S + 2, (H - 1) // S + 2
    gxs = np.minimum(np.arange(gw) * S, W - 1)
    gys = np.minimum(np.arange(gh) * S, H - 1)
    GX, GY = np.meshgrid(gxs, gys)
    cover = ndi.maximum_filter(a, size=2 * S + 1)[GY, GX]
    _, (niy, nix) = ndi.distance_transform_edt(~gmask, return_indices=True)
    NY, NX = niy[GY, GX], nix[GY, GX]
    _, (biy, bix) = ndi.distance_transform_edt(~bmask, return_indices=True) if bmask.any() else (None, (NY, NX))
    BY, BX = biy[GY, GX], bix[GY, GX]

    g_n = np.clip(gmap[NY, NX] / R / G_SCALE, 0, 1)
    g16 = np.round(g_n * 65535).astype(np.uint32)
    thick = np.clip(dt[BY, BX] / R / T_SCALE, 0, 1)
    # nós fora do corpo herdam espessura do vizinho, mas reduzida pela distância
    wid = np.clip(width[BY, BX] / R / T_SCALE, 0, 1)
    th_n = (tmap[NY, NX] % (2 * np.pi)) / (2 * np.pi)
    s_n = smap[NY, NX].astype(np.float64)
    c_g = cmap_[NY, NX]
    if spine_out is not None:
        s_n = smooth_on_grid(s_n, cover > 0.02, c_g, spine_out["len"], S)
    c_n = c_g
    txg, tyg = tx[NY, NX], ty[NY, NX]
    nxg, nyg = nx_[GY, GX], ny_[GY, GX]
    # onde a normal da borda é indefinida, usa a do pixel de corpo mais próximo
    z = (np.abs(nxg) + np.abs(nyg)) < 1e-3
    nxg = np.where(z, nx_[BY, BX], nxg); nyg = np.where(z, ny_[BY, BX], nyg)

    def u8(x):
        return np.clip(np.round(x * 255), 0, 255).astype(np.uint8)

    # 4 faixas RGB (sem alfa: o canvas 2D pré-multiplica e destruiria os dados)
    t0 = np.dstack([(g16 >> 8).astype(np.uint8), (g16 & 255).astype(np.uint8), u8(thick)])
    t1 = np.dstack([u8(np.clip(cover, 0, 1)), u8(th_n), u8(s_n)])
    t2 = np.dstack([(c_n * 16).astype(np.uint8), u8(wid), u8(txg * 0.5 + 0.5)])
    t3 = np.dstack([u8(tyg * 0.5 + 0.5), u8(nxg * 0.5 + 0.5), u8(nyg * 0.5 + 0.5)])
    field = np.concatenate([t0, t1, t2, t3], axis=0)
    Image.fromarray(field, "RGB").save(OUT / f"assets/field/{sid}.png", optimize=True)

    # ---------------- forma global
    n, phase, strength = polar_symmetry(a, lum, np.array(main["c"]), main["R"])
    wsum = a.sum()
    yy, xx = np.mgrid[0:H, 0:W]
    mx, my = (xx * a).sum() / wsum, (yy * a).sum() / wsum
    cxx = ((xx - mx) ** 2 * a).sum() / wsum
    cyy = ((yy - my) ** 2 * a).sum() / wsum
    cxy = ((xx - mx) * (yy - my) * a).sum() / wsum
    ev, evec = np.linalg.eigh(np.array([[cxx, cxy], [cxy, cyy]]))
    elong = float(math.sqrt(max(ev[1], 1e-6) / max(ev[0], 1e-6)))
    axis = float(math.atan2(evec[1, 1], evec[0, 1]))

    blobs = []
    if cfg.get("blobs"):
        blobs = detect_blobs(rgb, a, cfg["blobs"], main["R"])
    twist = []
    for fx, fy, fr, dirn in cfg.get("twist", []) or []:
        twist.append([round(PAD + fx * (W - 2 * PAD), 1), round(PAD + fy * (H - 2 * PAD), 1),
                      round(fr * max(W, H), 1), dirn])
    pivot = None
    if cfg.get("pivot"):
        band = side_band(ys, xs, cfg["pivot"], 0.03)
        pivot = [round(float(xs[band].mean()), 1), round(float(ys[band].mean()), 1)]
    base = None
    if anchor.startswith("base"):
        band = side_band(ys, xs, anchor.split(":")[1], 0.03)
        base = [round(float(xs[band].mean()), 1), round(float(ys[band].mean()), 1)]

    col = (rgb * a[..., None]).reshape(-1, 3).sum(0) / wsum

    return {
        "id": sid,
        "w": W, "h": H, "scale": round(scale, 4),
        "grid": [gw, gh, S],
        "R": round(R, 1),
        "center": main["c"],
        "comps": comps_out,
        "sym": {"n": n, "phase": round(phase, 4), "strength": round(strength, 4)},
        "elong": round(elong, 3), "axis": round(axis, 4),
        "spine": spine_out,
        "blobs": blobs, "twist": twist, "pivot": pivot, "base": base,
        "color": [round(float(v), 3) for v in col],
        "maxThick": round(float(dt.max() / R), 4),
    }


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--only", default=None)
    ap.add_argument("--jobs", type=int, default=max(1, (os.cpu_count() or 4) - 1))
    ap.add_argument("--merge-only", action="store_true", help="só remonta o manifesto a partir do cache")
    args = ap.parse_args()

    ann = json.loads((ROOT / "tools/annotations.json").read_text())
    ids = sorted(p.stem for p in SRC.glob("*.png"))
    if args.only:
        ids = [i for i in ids if any(i.startswith(x) for x in args.only.split(","))]
    jobs = []
    for sid in ids:
        grp = sid.split("-")[0]
        cfg = dict(ann["groups"][grp])
        cfg.update({k: v for k, v in ann["specimens"].get(sid, {}).items()})
        jobs.append((sid, cfg))

    manifest_path = OUT / "data/specimens.json"
    # resultados anteriores ficam em tools/.cache (um json por exemplar)
    old = {}
    if CACHE.exists():
        for f in CACHE.glob("*.json"):
            old[f.stem] = json.loads(f.read_text())
    if args.merge_only:
        jobs = []

    results = {}
    with ProcessPoolExecutor(args.jobs) as ex:
        for i, r in enumerate(ex.map(process, jobs)):
            results[r["id"]] = r
            print(f"[{i + 1}/{len(jobs)}] {r['id']}" + (f"  ERRO {r['error']}" if "error" in r else
                  f"  n={r['sym']['n']} comps={len(r['comps'])} spine={'s' if r['spine'] else '-'} blobs={len(r['blobs'])}"),
                  flush=True)

    old.update(results)
    specimens = []
    for sid in sorted(old):
        r = old[sid]
        if "error" in r:
            continue
        grp = sid.split("-")[0]
        cfg = dict(ann["groups"][grp])
        sp = ann["specimens"].get(sid, {})
        cfg.update(sp)
        name = sid.split("-", 1)[1].replace("_", " ")
        r.update({
            "group": grp, "name": name,
            "profile": cfg["profile"], "habitat": cfg["habitat"], "loc": cfg["loc"],
            "anchor": cfg["anchor"] if not cfg.get("head") else f"end:{cfg['head']}",
            "nota": cfg.get("nota", ""), "p": cfg.get("p", {}),
        })
        specimens.append(r)
    groups = {k: {kk: vv for kk, vv in v.items() if kk in ("nome", "taxon", "habitat", "desc")}
              for k, v in ann["groups"].items()}
    manifest_path.parent.mkdir(parents=True, exist_ok=True)
    manifest_path.write_text(json.dumps({"version": 1, "S": S, "G_SCALE": G_SCALE, "T_SCALE": T_SCALE,
                                         "groups": groups, "specimens": specimens}, ensure_ascii=False, default=float))
    print("manifesto:", manifest_path, len(specimens))


if __name__ == "__main__":
    sys.exit(main())
