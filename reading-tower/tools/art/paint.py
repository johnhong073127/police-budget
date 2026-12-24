"""油画处理：扭曲边缘 + Kuwahara 滤镜 + 画布纹理。用法：python3 paint.py <SVG 渲染目录> <输出目录>"""
import sys, glob, os, numpy as np
from concurrent.futures import ProcessPoolExecutor
from PIL import Image, ImageFilter
def noise(h, w, s, rng):
    n = Image.fromarray((rng.random((h // s + 2, w // s + 2)) * 255).astype('uint8')).resize((w, h), Image.BICUBIC)
    return np.asarray(n, float) / 255 - .5
def box(a, r):
    c = np.pad(a, ((r + 1, r), (r + 1, r)) + ((0, 0),) * (a.ndim - 2), 'edge').cumsum(0).cumsum(1); k = 2 * r + 1
    return (c[k:, k:] - c[:-k, k:] - c[k:, :-k] + c[:-k, :-k]) / k ** 2
def kuwahara(a, r):
    m = box(a, r // 2 or 1); v = (box(a * a, r // 2 or 1) - m * m).sum(2); best = np.full(v.shape, 1e9); out = a.copy(); q = r // 2 + 1
    for dy, dx in ((-q, -q), (-q, q), (q, -q), (q, q), (0, q), (0, -q), (q, 0), (-q, 0)):
        V = np.roll(v, (dy, dx), (0, 1)); M = np.roll(m, (dy, dx), (0, 1)); k = V < best; best[k] = V[k]; out[k] = M[k]
    return out
def run(f):
    dst = sys.argv[2]; n = os.path.basename(f)[:-4]; im = Image.open(f).convert('RGB'); w, h = im.size; rng = np.random.default_rng(7); a = np.asarray(im, float)
    small = n[0] == 'r'; amp = 3 if small else 6
    y, x = np.mgrid[:h, :w]; X = np.clip(x + noise(h, w, 20, rng) * amp, 0, w - 1).astype(int); Y = np.clip(y + noise(h, w, 20, rng) * amp, 0, h - 1).astype(int)
    a = a[Y, X]; a = .75 * kuwahara(kuwahara(a, 5), 3) + .25 * a
    a += (noise(h, w, 3, rng) * 16 + noise(h, w, 60, rng) * 14)[..., None]
    t = np.clip(a / 255, 0, 1); t = t * t * (3 - 2 * t) * .55 + t * .45
    im = Image.fromarray((np.clip(t, 0, 1) * 255).astype('uint8')).filter(ImageFilter.UnsharpMask(2, 90, 2))
    im.save(f'{dst}/{n}.jpg', quality=82, optimize=True, progressive=True)
if __name__ == '__main__':
    with ProcessPoolExecutor() as e: list(e.map(run, glob.glob(sys.argv[1] + '/*.png')))
