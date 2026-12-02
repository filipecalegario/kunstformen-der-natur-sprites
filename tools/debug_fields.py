#!/usr/bin/env python3
"""Painel de depuração: textura+esqueleto+blobs | g | theta | s | espessura | tangente."""
import json, sys
from pathlib import Path
import numpy as np, cv2
from PIL import Image
ROOT = Path(__file__).resolve().parent.parent
man = json.loads((ROOT / "web/data/specimens.json").read_text())
out = Path(sys.argv[1]); out.mkdir(parents=True, exist_ok=True)
pref = sys.argv[2] if len(sys.argv) > 2 else ""
C = 240
def cm(x, name=cv2.COLORMAP_TURBO):
    return cv2.applyColorMap(np.clip(x * 255, 0, 255).astype(np.uint8), name)[..., ::-1]
for sp in man["specimens"]:
    if not sp["id"].startswith(pref): continue
    tex = np.asarray(Image.open(ROOT / f"web/assets/tex/{sp['id']}.webp").convert("RGBA")).astype(np.float32) / 255
    f = np.asarray(Image.open(ROOT / f"web/assets/field/{sp['id']}.png")).astype(np.float32)
    gw, gh, S = sp["grid"]
    T0, T1, T2, T3 = f[:gh], f[gh:2 * gh], f[2 * gh:3 * gh], f[3 * gh:]
    A = np.dstack([T0, T1[..., :1]]); B = np.dstack([T1[..., 1:], T2[..., :2]]); Cc = np.dstack([T2[..., 2:], T3])
    cov = A[..., 3] / 255 > 0.02
    g = (A[..., 0] * 256 + A[..., 1]) / 65535 * 4
    H, W = tex.shape[:2]
    bg = np.full((H, W, 3), 0.15, np.float32)
    comp = tex[..., :3] * tex[..., 3:] + bg * (1 - tex[..., 3:])
    comp = (comp * 255).astype(np.uint8).copy()
    if sp["spine"]:
        pts = np.array(sp["spine"]["pts"], np.int32)
        cv2.polylines(comp, [pts], False, (255, 0, 255), 3)
        cv2.circle(comp, tuple(pts[0]), 8, (0, 255, 0), -1)
    for c in sp["comps"]:
        cv2.circle(comp, (int(c["c"][0]), int(c["c"][1])), int(c["rc"]), (0, 255, 255), 2)
    for x, y, r in sp["blobs"]:
        cv2.circle(comp, (int(x), int(y)), int(r), (255, 80, 0), 2)
    for x, y, r, d in sp.get("twist", []):
        cv2.circle(comp, (int(x), int(y)), int(r), (0, 120, 255), 3)
    for key in ("pivot", "base"):
        if sp.get(key): cv2.circle(comp, (int(sp[key][0]), int(sp[key][1])), 10, (255, 0, 0), -1)
    def up(img):
        im = cv2.resize(img.astype(np.uint8), (W, H), interpolation=cv2.INTER_NEAREST)
        return im
    gimg = cm(np.clip(g / max(g[cov].max(), 1e-3), 0, 1)); gimg[~cov] = 30
    timg = cm(B[..., 0] / 255, cv2.COLORMAP_HSV); timg[~cov] = 30
    simg = cm(B[..., 1] / 255); simg[~cov] = 30
    kimg = cm(A[..., 2] / 255 * 4, cv2.COLORMAP_VIRIDIS); kimg[~cov] = 30
    tx, ty = Cc[..., 0] / 127.5 - 1, Cc[..., 1] / 127.5 - 1
    ang = (np.arctan2(ty, tx) / (2 * np.pi)) % 1
    tang = cm(ang, cv2.COLORMAP_HSV); tang[~cov] = 30
    panels = [comp] + [up(p) for p in (gimg, timg, simg, kimg, tang)]
    panels = [cv2.resize(p, (int(C * W / max(W, H)), int(C * H / max(W, H)))) for p in panels]
    ph = max(p.shape[0] for p in panels)
    row = np.concatenate([np.pad(p, ((0, ph - p.shape[0]), (2, 2), (0, 0))) for p in panels], axis=1)
    cv2.putText(row, sp["id"], (4, 14), cv2.FONT_HERSHEY_SIMPLEX, 0.45, (255, 255, 255), 1)
    Image.fromarray(row).save(out / f"{sp['id']}.jpg", quality=85)
