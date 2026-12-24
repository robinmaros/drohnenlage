#!/usr/bin/env python3
"""Erzeugt eine nachgestellte Spielszene für den OCR-Test (Rohdaten BGRA, gzip).
Kein echter Screenshot: prüft nur, ob Beschriftungen auf unruhigem Hintergrund gefunden werden."""
import gzip, json, random, sys
from pathlib import Path
import numpy as np
from PIL import Image, ImageDraw, ImageFilter, ImageFont

out = Path(sys.argv[1]); W, H = int(sys.argv[2]), int(sys.argv[3])
size = int(H * 0.0175)
alpha = float(sys.argv[5]) if len(sys.argv) > 5 else 1  # Deckkraft der Kästen
rnd = random.Random(7); nr = np.random.default_rng(7)
bg = Image.new('RGB', (W, H))
for s, a in ((8, 60), (32, 70), (120, 60)):
    n = Image.fromarray((nr.random((H // s + 2, W // s + 2, 3)) * a).astype('uint8')).resize((W, H), Image.BICUBIC)
    bg = Image.fromarray(np.clip(np.asarray(bg).astype(int) + np.asarray(n), 0, 255).astype('uint8'))
d = ImageDraw.Draw(bg)
for _ in range(60):
    x, y = rnd.randrange(W), rnd.randrange(H); r = rnd.randrange(4, 60)
    d.ellipse((x, y, x + r, y + r), fill=tuple(rnd.randrange(90, 220) for _ in range(3)))
bg = bg.filter(ImageFilter.GaussianBlur(2)); d = ImageDraw.Draw(bg)
font = ImageFont.truetype(sys.argv[4], size)
L = [('Divine Orb', (0, 0, 0), (255, 255, 255)), ('3x Exalted Orb', (170, 158, 129), (20, 20, 20)), ('Heavy Belt', (175, 96, 37), (12, 10, 8)),
     ('Imperial Robe', (255, 255, 119), (12, 10, 8)), ('Full Plate', (200, 200, 200), (12, 10, 8)), ('Scroll of Wisdom', (170, 158, 129), (12, 10, 8)),
     ('Göttliche Sphäre', (0, 0, 0), (249, 150, 25)), ('Chaossphäre', (255, 255, 255), (120, 20, 80)), ('Pearl Ring', (136, 136, 255), (12, 10, 8)),
     ('2x Orb of Augmentation', (170, 158, 129), (12, 10, 8)), ('Silk Robe', (255, 255, 119), (60, 40, 10)), ('Uncut Skill Gem', (27, 162, 155), (12, 10, 8))]
truth = []
cols = 3
for i, (t, fg, box) in enumerate(L):
    w = d.textlength(t, font=font); pad = size * 0.5
    x = int(W * (0.12 + 0.27 * (i % cols)) + rnd.randrange(-40, 40)); y = int(H * (0.18 + 0.15 * (i // cols)) + rnd.randrange(-25, 25))
    b = (x, y, x + w + 2 * pad, y + size * 1.45)
    ib = tuple(int(v) for v in b)
    crop = bg.crop(ib); bg.paste(Image.blend(crop, Image.new('RGB', crop.size, box), alpha), ib)
    d.rectangle(b, outline=fg if i % 2 else None)
    d.text((x + pad, y + size * 0.12), t, font=font, fill=fg)
    truth.append({'t': t, 'x': x, 'y': y})
out.mkdir(parents=True, exist_ok=True)
a = np.asarray(bg.convert('RGBA'))[:, :, [2, 1, 0, 3]]
(out / 'scene.bgra.gz').write_bytes(gzip.compress(a.tobytes(), 9))
(out / 'scene.json').write_text(json.dumps({'w': W, 'h': H, 'truth': truth}, ensure_ascii=False))
bg.save(out / 'scene.png')
