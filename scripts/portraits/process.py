"""Turn cut-out photographs into one consistent set: black and white, same head size, transparent background.
usage: uv run --with pillow python3 scripts/portraits/process.py <cutout-dir> <faces.json> <out-dir>
faces.json: { "<person>": { "eyesX", "eyesY", "chinY" (pixels, as printed by face.swift), "zoom", "shift" (small corrections by eye),
"keep" (optional: right edge and bottom edge on the finished card, to leave out a lectern or a stray hand) } }"""
import json, os, sys
from PIL import Image, ImageChops, ImageOps, ImageFilter

src, faces, out = sys.argv[1], json.load(open(sys.argv[2])), sys.argv[3]
DARK, LIGHT = (28, 18, 22), (255, 246, 240)
W, H, FACE = 900, 900, 170  # canvas, and the distance from eyes to chin of every head on it
os.makedirs(out, exist_ok=True)
sizes = {}
for name, f in faces.items():
    im = Image.open(os.path.join(src, f"{name}.png")).convert("RGBA")
    alpha = im.getchannel("A").point(lambda a: 0 if a < 40 else a)
    grey = ImageOps.grayscale(im.convert("RGB"))
    grey = ImageOps.autocontrast(grey, cutoff=(1, 1), mask=alpha.point(lambda a: 255 if a > 200 else 0))
    k = FACE * f.get("zoom", 1) / (f["chinY"] - f["eyesY"])
    size = (round(im.width * k), round(im.height * k))
    grey, alpha = grey.resize(size, Image.LANCZOS), alpha.resize(size, Image.LANCZOS)
    # A clean paper edge: smooth the outline, bring it in by a pixel or two and drop faint leftovers of the background.
    soft = alpha.filter(ImageFilter.GaussianBlur(2.4)).point(lambda a: max(0, min(255, round((a - 140) * 255 / 70))))
    alpha = ImageChops.darker(alpha.point(lambda a: 255 if a > 128 else a), soft)
    if k < 1: grey = grey.filter(ImageFilter.UnsharpMask(2, 60, 2))
    tint = ImageOps.colorize(grey, DARK, LIGHT, mid=(148, 128, 126))
    tint.putalpha(alpha)
    cx = f["eyesX"] * k + f.get("shift", 0)
    head = alpha.crop((max(0, round(cx - FACE)), 0, min(size[0], round(cx + FACE)), size[1])).getbbox()
    top = head[1]
    box = (round(cx - W / 2), top, round(cx + W / 2), top + H)
    card = Image.new("RGBA", (W, H), (0, 0, 0, 0))
    part = tint.crop((max(box[0], 0), box[1], min(box[2], tint.width), min(box[3], tint.height)))
    card.paste(part, (max(-box[0], 0), 0))
    bb = card.getchannel("A").getbbox()
    card = card.crop((0, bb[1], W, bb[3]))  # no empty rows above the hair or under the shoulders
    if "keep" in f: kept = Image.new("RGBA", (W, f["keep"][1]), (0, 0, 0, 0)); kept.paste(card.crop((0, 0, f["keep"][0], f["keep"][1])), (0, 0)); card = kept
    card.save(os.path.join(out, f"{name}.webp"), quality=84, method=4)
    # The bust that stands on a column: straight sides, cut at the same distance below every chin.
    below = round(f["chinY"] * k - box[1] + 0.42 * FACE)
    bust = card.crop((W // 2 - 165, 0, W // 2 + 165, min(below, card.height)))
    bust.save(os.path.join(out, f"{name}-bust.webp"), quality=84, method=4)
    sizes[name] = { 'wide': [card.width, card.height], 'bust': [bust.width, bust.height] }
json.dump(sizes, open(os.path.join(out, "sizes.json"), "w"), indent=1, sort_keys=True)
