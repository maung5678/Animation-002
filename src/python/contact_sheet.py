#!/usr/bin/env python3
# =============================================================================
#  contact_sheet.py · Python (Pillow) — QA contact sheets.
#  Tiles rendered frames into one image with a time stamp under each, so a
#  whole scene (or the whole film) can be reviewed at a glance.
#
#  usage: contact_sheet.py <out.png> <cols> <thumb_width> frame1.png [frame2.png ...]
#         frame names like f_12.50.png (or 000123.png + --fps 30) give the label
# =============================================================================
import re
import sys
from pathlib import Path

from PIL import Image, ImageDraw, ImageFont


def label_for(path: Path, fps: float | None) -> str:
    m = re.search(r"f_([0-9.]+)\.png$", path.name)
    if m:
        return f"t = {float(m.group(1)):.2f} s"
    m = re.search(r"(\d+)\.png$", path.name)
    if m and fps:
        n = int(m.group(1))
        return f"#{n}  t = {n / fps:.2f} s"
    return path.stem


def main(argv: list[str]) -> int:
    fps = None
    if "--fps" in argv:
        i = argv.index("--fps")
        fps = float(argv[i + 1])
        del argv[i:i + 2]
    if len(argv) < 5:
        print(__doc__ or "usage: contact_sheet.py out.png cols width frames...", file=sys.stderr)
        return 1
    out, cols, tw = Path(argv[1]), int(argv[2]), int(argv[3])
    frames = [Path(p) for p in argv[4:]]
    first = Image.open(frames[0])
    th = round(tw * first.height / first.width)
    pad, cap = 8, 26
    rows = (len(frames) + cols - 1) // cols
    sheet = Image.new("RGB", (cols * (tw + pad) + pad, rows * (th + cap + pad) + pad), (18, 20, 28))
    draw = ImageDraw.Draw(sheet)
    try:
        font = ImageFont.truetype("DejaVuSans.ttf", 16)
    except OSError:
        font = ImageFont.load_default()
    for i, f in enumerate(frames):
        im = Image.open(f).convert("RGB").resize((tw, th), Image.LANCZOS)
        x = pad + (i % cols) * (tw + pad)
        y = pad + (i // cols) * (th + cap + pad)
        sheet.paste(im, (x, y))
        draw.text((x + 4, y + th + 4), label_for(f, fps), fill=(220, 225, 240), font=font)
    sheet.save(out)
    print(f"[py] contact sheet: {len(frames)} frames → {out}", file=sys.stderr)
    return 0


if __name__ == "__main__":
    sys.exit(main(sys.argv))
