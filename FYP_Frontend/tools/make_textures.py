"""Paints the surface textures for the 3D prototype (run once; the results are committed).

    python3 tools/make_textures.py

Writes WebP files into src/components/three/tex/. Everything is generated from seeded noise,
so there are no third-party images and no licence questions. Every texture tiles seamlessly.

  clay_*   fired terracotta: mottling, grit, faint throwing lines, a little white salt bloom
  soil_*   potting mix: crumbs, perlite, bark bits
  wood_*   birch plywood veneer
  leaf_*   grass-type leaf blade: parallel veins, midrib, margins (u = across, v = along)
  water_n  gentle ripples
  scratch  micro scratches and smudges for clear plastic (roughness)
"""
import os
import numpy as np
from PIL import Image
from scipy import ndimage
from scipy.spatial import cKDTree

OUT = os.path.join(os.path.dirname(__file__), '..', 'src', 'components', 'three', 'tex')
os.makedirs(OUT, exist_ok=True)


# ------------------------------------------------------------------ noise helpers (all periodic)
def vnoise(h, w, cy, cx, rng, order=3):
    g = rng.random((max(1, int(cy)), max(1, int(cx)))).astype(np.float32)
    z = ndimage.zoom(g, (h / g.shape[0], w / g.shape[1]), order=order, mode='grid-wrap', grid_mode=True)
    return z[:h, :w]


def fbm(h, w, cy, cx, octaves, rng, persistence=0.5):
    total = np.zeros((h, w), np.float32)
    amp, norm = 1.0, 0.0
    for _ in range(octaves):
        if cy > h or cx > w:
            break
        total += amp * vnoise(h, w, cy, cx, rng)
        norm += amp
        amp *= persistence
        cy *= 2
        cx *= 2
    return norm_01(total / norm)


def norm_01(a):
    lo, hi = np.percentile(a, 0.5), np.percentile(a, 99.5)
    return np.clip((a - lo) / (hi - lo + 1e-6), 0, 1).astype(np.float32)


def worley(h, w, n, rng):
    pts = rng.random((n, 2)) * [h, w]
    tree = cKDTree(pts, boxsize=[h, w])
    yy, xx = np.mgrid[0:h, 0:w]
    q = np.stack([yy.ravel() + 0.5, xx.ravel() + 0.5], 1)
    d, i = tree.query(q, k=2)
    return d[:, 0].reshape(h, w).astype(np.float32), d[:, 1].reshape(h, w).astype(np.float32), i[:, 0].reshape(h, w)


def blur(a, s):
    return ndimage.gaussian_filter(a, s, mode='wrap')


def dots(h, w, count, rmin, rmax, rng, soft=0.8):
    """Soft round dots at random places (periodic). Returns a 0..1 mask."""
    m = np.zeros((h, w), np.float32)
    ys = rng.integers(0, h, count)
    xs = rng.integers(0, w, count)
    rs = rng.uniform(rmin, rmax, count)
    for y, x, r in zip(ys, xs, rs):
        R = int(np.ceil(r + 2))
        yy, xx = np.mgrid[-R:R + 1, -R:R + 1]
        d = np.sqrt(yy ** 2 + xx ** 2)
        v = np.clip((r - d) / soft + 0.5, 0, 1)
        iy = (yy + y) % h
        ix = (xx + x) % w
        m[iy, ix] = np.maximum(m[iy, ix], v)
    return m


def normal_map(height, strength):
    dx = (np.roll(height, -1, 1) - np.roll(height, 1, 1)) * 0.5
    dy = (np.roll(height, -1, 0) - np.roll(height, 1, 0)) * 0.5
    n = np.stack([-dx * strength, dy * strength, np.ones_like(height)], -1)
    n /= np.linalg.norm(n, axis=-1, keepdims=True)
    return (n * 0.5 + 0.5)


def save_rgb(name, rgb, q=88):
    img = Image.fromarray((np.clip(rgb, 0, 1) * 255 + 0.5).astype(np.uint8), 'RGB')
    img.save(os.path.join(OUT, name), 'WEBP', quality=q, method=6)
    print(f'{name:22s} {img.size[0]}x{img.size[1]}  {os.path.getsize(os.path.join(OUT, name)) // 1024} KB')


def save_gray(name, g, q=88):
    save_rgb(name, np.repeat(g[..., None], 3, -1), q)


def srgb(hexstr):
    hexstr = hexstr.lstrip('#')
    return np.array([int(hexstr[i:i + 2], 16) / 255 for i in (0, 2, 4)], np.float32)


def mix(a, b, t):
    t = t[..., None] if np.ndim(t) == 2 else t
    return a * (1 - t) + b * t


# ------------------------------------------------------------------ terracotta
def clay():
    rng = np.random.default_rng(11)
    H, W = 1024, 2048
    base = srgb('#b4643c')
    warm = srgb('#c9794a')
    dark = srgb('#8e4a2b')
    pale = srgb('#d69a70')
    big = fbm(H, W, 3, 6, 5, rng)
    mid = fbm(H, W, 12, 24, 5, rng, 0.55)
    rgb = mix(mix(dark, base, np.clip(big * 1.6, 0, 1)), warm, np.clip(big - 0.45, 0, 1) * 1.4)
    rgb = mix(rgb, pale, np.clip(mid - 0.62, 0, 1) * 0.9)
    # faint throwing / mould lines running around the pot (horizontal in texture space)
    wob = fbm(H, W, 2, 16, 3, rng)
    v = np.linspace(0, 1, H, endpoint=False)[:, None]
    rings = np.sin((v * 46 + wob * 0.9) * 2 * np.pi) * 0.5 + 0.5
    rings2 = np.sin((v * 131 + wob * 2.0) * 2 * np.pi) * 0.5 + 0.5
    rgb *= (0.975 + 0.035 * rings)[..., None]
    # grit: dark iron specks and pale sand grains
    fine = vnoise(H, W, H // 2, W // 2, rng, order=1)
    dark_specks = dots(H, W, 9000, 0.4, 1.6, rng)
    pale_specks = dots(H, W, 7000, 0.4, 1.3, rng)
    rgb = mix(rgb, srgb('#5a2a16'), dark_specks * 0.55)
    rgb = mix(rgb, srgb('#e9c39c'), pale_specks * 0.45)
    rgb *= (0.96 + 0.08 * fine)[..., None]
    # white salt bloom (efflorescence) in soft patches, very light
    bloom = np.clip(fbm(H, W, 6, 12, 6, rng, 0.62) - 0.66, 0, 1) * 2.8
    bloom *= np.clip(fbm(H, W, 48, 96, 3, rng) * 1.6 - 0.4, 0, 1)
    rgb = mix(rgb, srgb('#e4d6c6'), np.clip(bloom, 0, 1) * 0.3)
    save_rgb('clay_albedo.webp', rgb)
    # height: grit + lines + soft undulation
    pits = worley(H, W, 2600, rng)[0]
    pits = np.clip(1 - pits / 6.0, 0, 1) ** 2
    height = 0.55 * blur(fine, 0.7) + 0.5 * dark_specks + 0.35 * pale_specks - 0.6 * pits + 0.25 * rings2 + 1.2 * blur(mid, 6)
    n = normal_map(height, 2.2)
    n = np.asarray(Image.fromarray((n * 255).astype(np.uint8)).resize((W // 2, H // 2), Image.LANCZOS)) / 255.0
    save_rgb('clay_normal.webp', n, 86)
    rough = 0.80 + 0.12 * blur(fine, 1) + 0.1 * np.clip(bloom, 0, 1) - 0.05 * big
    save_gray('clay_rough.webp', np.clip(rough, 0, 1))


# ------------------------------------------------------------------ potting soil
def soil():
    rng = np.random.default_rng(21)
    S = 1024
    height = np.zeros((S, S), np.float32)
    tone = np.zeros((S, S), np.float32)
    for n, amp in ((260, 1.0), (1400, 0.7), (6500, 0.45)):
        F1, F2, idx = worley(S, S, n, rng)
        r = np.sqrt(S * S / n) * 0.62
        dome = np.clip(1 - (F1 / r) ** 2, 0, 1) ** 0.7
        # soften where two crumbs meet
        dome *= np.clip((F2 - F1) / (r * 0.35), 0, 1) ** 0.35
        height = np.maximum(height, dome * amp)
        cell = rng.random(idx.max() + 1)[idx].astype(np.float32)
        tone = np.where(dome * amp >= height - 1e-6, cell, tone)
    big = fbm(S, S, 4, 4, 5, rng)
    grain = vnoise(S, S, S // 2, S // 2, rng, order=1)
    base = mix(srgb('#3a281c'), srgb('#61462f'), tone * 0.65 + big * 0.35)
    shade = 0.55 + 0.45 * np.clip(height, 0, 1) ** 0.8  # crevices between crumbs are dark
    rgb = base * shade[..., None]
    rgb *= (0.9 + 0.2 * grain)[..., None]
    # bark and organic bits: small reddish flakes
    flakes = np.zeros((S, S), np.float32)
    for _ in range(900):
        y, x = rng.integers(0, S, 2)
        L, Wd, a = rng.uniform(3, 10), rng.uniform(1.0, 2.6), rng.uniform(0, np.pi)
        R = int(L + 3)
        yy, xx = np.mgrid[-R:R + 1, -R:R + 1]
        u = xx * np.cos(a) + yy * np.sin(a)
        v = -xx * np.sin(a) + yy * np.cos(a)
        val = np.clip(1 - (u / L) ** 2 - (v / Wd) ** 2, 0, 1) ** 0.5
        iy, ix = (yy + y) % S, (xx + x) % S
        flakes[iy, ix] = np.maximum(flakes[iy, ix], val)
    rgb = mix(rgb, srgb('#4f2d1b') * (0.8 + 0.4 * grain)[..., None], flakes * 0.6)
    # perlite: irregular white lumps made of a few overlapping blobs
    perlite = np.zeros((S, S), np.float32)
    for _ in range(3):
        perlite = np.maximum(perlite, dots(S, S, 260, 1.2, 3.4, rng, soft=1.4))
    perlite = np.clip(blur(perlite, 1.1) * 1.9 - 0.35, 0, 1)
    perlite *= np.clip(vnoise(S, S, S // 6, S // 6, rng) * 1.8 - 0.2, 0, 1)  # ragged edges
    pore = vnoise(S, S, S // 3, S // 3, rng, order=1)
    rgb = mix(rgb, srgb('#ece8e0') * (0.78 + 0.22 * pore)[..., None], perlite)
    # a few small stones
    stones = dots(S, S, 120, 2.5, 6.0, rng, soft=1.5)
    rgb = mix(rgb, srgb('#7a7064') * (0.85 + 0.3 * big)[..., None], stones * 0.85)
    save_rgb('soil_albedo.webp', rgb)
    h = 1.6 * height + 0.35 * grain + 1.4 * perlite + 0.9 * flakes + 1.8 * stones + 0.6 * big
    n = normal_map(blur(h, 0.7), 3.0)
    save_rgb('soil_normal.webp', n, 84)
    rough = 0.94 - 0.05 * stones - 0.03 * flakes
    save_gray('soil_rough.webp', np.clip(rough, 0, 1))


# ------------------------------------------------------------------ birch plywood
def wood():
    rng = np.random.default_rng(31)
    H, W = 512, 1024
    streak = fbm(H, W, 48, 3, 4, rng, 0.55)  # long streaks along the board
    figure = fbm(H, W, 3, 2, 3, rng)
    y = np.linspace(0, 1, H, endpoint=False)[:, None]
    lines = np.sin((y * 38 + figure * 2.2 + streak * 0.35) * 2 * np.pi)
    late = np.clip((lines - 0.86) / 0.14, 0, 1)  # thin darker growth lines
    pores = vnoise(H, W, H // 2, W // 16, rng, order=1)
    rgb = mix(srgb('#e2c9a3'), srgb('#cfae82'), streak * 0.55 + figure * 0.25)
    rgb = mix(rgb, srgb('#b8935f'), late * 0.45)
    rgb *= (0.965 + 0.05 * pores)[..., None]
    save_rgb('wood_albedo.webp', rgb)
    height = 0.5 * late + 0.5 * pores + 0.3 * streak
    save_rgb('wood_normal.webp', normal_map(blur(height, 0.8), 1.0), 88)


# ------------------------------------------------------------------ grass-type leaf blade (u across, v along)
def leaf():
    rng = np.random.default_rng(41)
    H, W = 1024, 256
    u = np.linspace(0, 1, W)[None, :]
    v = np.linspace(1, 0, H)[:, None]  # image top = leaf tip (v = 1)
    # parallel veins: many fine ones, every fourth a little stronger
    n_veins = 30
    ph = (u * n_veins) % 1
    fine_v = np.exp(-((ph - 0.5) ** 2) / 0.012)
    strong = np.exp(-((((u * n_veins / 4) % 1) - 0.5) ** 2) / 0.004)
    midrib = np.exp(-((u - 0.5) ** 2) / 0.0009)
    margin = np.clip(1 - np.minimum(u, 1 - u) / 0.035, 0, 1)
    mott = fbm(H, W, 32, 8, 4, rng)
    streak = fbm(H, W, 6, 40, 3, rng)
    lum = 0.93 - 0.05 * fine_v - 0.04 * strong + 0.12 * midrib + 0.06 * margin + 0.05 * (mott - 0.5) + 0.04 * (streak - 0.5)
    # a few tiny pale flecks
    lum += dots(H, W, 260, 0.5, 1.4, rng) * 0.08
    lum = np.clip(lum, 0, 1)
    # colour: albedo is mostly neutral (the crop colour comes from each leaf), with a warmer tip and base
    rgb = np.repeat(lum[..., None], 3, -1)
    tip = np.clip((v - 0.8) / 0.2, 0, 1) ** 1.5
    rgb = mix(rgb, rgb * srgb('#f4e2a8') / srgb('#ffffff'), tip * 0.7)
    base = np.clip((0.06 - v) / 0.06, 0, 1)
    rgb = mix(rgb, rgb * srgb('#fbf3d6'), base * 0.6)
    save_rgb('leaf_albedo.webp', rgb)
    height = -0.8 * fine_v - 0.6 * strong + 2.2 * midrib + 0.25 * mott
    save_rgb('leaf_normal.webp', normal_map(blur(height, 0.6), 2.0), 92)


# ------------------------------------------------------------------ water ripples
def water():
    rng = np.random.default_rng(51)
    S = 512
    h = 0.6 * fbm(S, S, 4, 4, 5, rng) + 0.4 * fbm(S, S, 10, 7, 4, rng)
    save_rgb('water_normal.webp', normal_map(blur(h, 1.2), 6.0), 92)


# ------------------------------------------------------------------ clear plastic: micro scratches and smudges (roughness)
def scratches():
    rng = np.random.default_rng(61)
    S = 1024
    r = np.full((S, S), 0.06, np.float32)
    smudge = np.clip(fbm(S, S, 3, 3, 5, rng) - 0.55, 0, 1) * 0.35
    r += smudge
    img = np.zeros((S, S), np.float32)
    for _ in range(160):
        y0, x0 = rng.uniform(0, S, 2)
        a = rng.normal(0, 0.5) + (np.pi / 2 if rng.random() < 0.5 else 0)
        L = rng.uniform(12, 90)
        n = int(L)
        t = np.linspace(0, 1, n)
        ys = (y0 + np.sin(a) * L * t + np.sin(t * 3) * rng.uniform(-2, 2)) % S
        xs = (x0 + np.cos(a) * L * t) % S
        img[ys.astype(int), xs.astype(int)] = np.maximum(img[ys.astype(int), xs.astype(int)], rng.uniform(0.08, 0.3))
    r += blur(img, 0.6) * 0.9
    save_gray('scratch_rough.webp', np.clip(r, 0, 1))


# ------------------------------------------------------------------ distant farmland: a quilt of parcels
def farmland():
    rng = np.random.default_rng(71)
    S = 2048
    palette = [srgb(c) for c in ('#5f7f34', '#7d9a45', '#93a84e', '#b9a54a', '#8c6d4a', '#a89066', '#4f6b30', '#6f8c3c')]
    rgb = np.zeros((S, S, 3), np.float32)
    lines = np.zeros((S, S), np.float32)

    def cuts(total, lo, hi):
        """Random lengths between lo and hi that add up to total exactly (so the texture tiles)."""
        out = []
        while sum(out) < total:
            out.append(int(rng.uniform(lo, hi)))
        out[-1] -= sum(out) - total
        if out[-1] < lo * 0.5 and len(out) > 1:
            last = out.pop()
            out[-1] += last
        return out

    y0 = 0
    for bh in cuts(S, 110, 260):  # bands of fields
        x0 = 0
        for pw in cuts(S, 90, 420):  # fields along the band, long and narrow like Punjab plots
            col = palette[rng.integers(len(palette))] * rng.uniform(0.9, 1.08)
            yy, xx = np.mgrid[0:bh, 0:pw]
            period = rng.uniform(7, 14)
            rows = (np.sin((xx if rng.random() < 0.6 else yy) / period * 2 * np.pi) * 0.5 + 0.5)[..., None]
            rgb[y0:y0 + bh, x0:x0 + pw] = col * (0.9 + 0.12 * rows)
            lines[y0:y0 + bh, x0:x0 + 3] = 1
            x0 += pw
        lines[y0:y0 + 3, :] = 1
        y0 += bh
    rgb *= (0.92 + 0.16 * fbm(S, S, 24, 24, 4, rng))[..., None]
    lines = blur(lines, 1.0)
    rgb = mix(rgb, srgb('#b8a07a'), np.clip(lines * 1.4, 0, 1) * 0.8)
    save_rgb('farmland.webp', rgb, 84)

if __name__ == '__main__':
    clay()
    soil()
    wood()
    leaf()
    water()
    scratches()
    farmland()
