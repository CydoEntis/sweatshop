"""Builds the app icons from the angry-factory art, a transparent PNG.

    python3 scripts/make-icons.py path/to/factory.png

Needs Pillow, and pnpm for Tauri's own icon step. Big sizes show the whole factory on its
tile; 44 px and smaller close in on the face, which is all that reads that small.
"""

import shutil
import subprocess
import sys
from pathlib import Path

from PIL import Image, ImageDraw, ImageFilter

ROOT = Path(__file__).resolve().parent.parent
ICONS = ROOT / "src-tauri" / "icons"
N = 1024
SMALL_UP_TO = 44
ICO_SIZES = [16, 24, 32, 48, 64, 128, 256]

m = Image.open(sys.argv[1]).convert("RGBA")
art = m.crop(m.getchannel("A").point(lambda a: 255 if a > 8 else 0).getbbox())


def tile(zoom, focus=None):
    """The factory on the warm tile; with a focus (a point in the art, 0..1) it closes in on it."""
    bg=Image.new('RGBA',(N,N),(20,11,7,255))
    glow=Image.new('L',(N,N),0); d=ImageDraw.Draw(glow)
    d.ellipse((N*0.12,N*0.18,N*0.88,N*0.98),fill=255)
    glow=glow.filter(ImageFilter.GaussianBlur(N*0.12))
    bg=Image.composite(Image.new('RGBA',(N,N),(255,90,31,255)),bg,glow.point(lambda v:int(v*0.42)))
    side=int(N*0.86*zoom); w,h=art.size; sc=side/max(w,h)
    a=art.resize((int(w*sc),int(h*sc)),Image.LANCZOS)
    if focus is None: x,y=(N-a.width)//2,(N-a.height)//2+int(N*0.03)
    else: x,y=int(N/2-focus[0]*a.width),int(N/2-focus[1]*a.height)
    layer=Image.new('RGBA',(N,N),(0,0,0,0)); layer.paste(a,(x,y),a)
    bg.alpha_composite(layer)
    mask=Image.new('L',(N,N),0); R=int(N*0.22)
    ImageDraw.Draw(mask).rounded_rectangle((0,0,N-1,N-1),R,fill=255)
    t=Image.new('RGBA',(N,N),(0,0,0,0)); t.paste(bg,(0,0),mask)
    ImageDraw.Draw(t).rounded_rectangle((6,6,N-7,N-7),R-6,outline=(255,122,40,200),width=12 if focus is None else 28)
    return t


big = tile(1)
small = tile(1.7, (0.6, 0.68))
big.save(ROOT / "app-icon.png")
subprocess.run(["pnpm", "tauri", "icon", "app-icon.png"], cwd=ROOT, check=True, shell=sys.platform == "win32")
for extra in ("android", "ios"):
    shutil.rmtree(ICONS / extra, ignore_errors=True)


def pick(n):
    return (small if n <= SMALL_UP_TO else big).resize((n, n), Image.LANCZOS)


for name, n in [("32x32.png", 32), ("Square30x30Logo.png", 30), ("Square44x44Logo.png", 44)]:
    pick(n).save(ICONS / name, optimize=True)
images = [pick(n) for n in ICO_SIZES]
images[-1].save(ICONS / "icon.ico", format="ICO", sizes=[(n, n) for n in ICO_SIZES], append_images=images[:-1])
small.resize((64, 64), Image.LANCZOS).save(ROOT / "public" / "favicon.png", optimize=True)
small.resize((96, 96), Image.LANCZOS).save(ROOT / "src" / "assets" / "brand" / "mark.png", optimize=True)
