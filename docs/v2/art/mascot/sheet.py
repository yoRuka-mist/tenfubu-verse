import sys
from pathlib import Path
from PIL import Image, ImageDraw
ns=sys.argv[2:]; t=480; o=Image.new("RGB",(t*len(ns),t*3)); d=ImageDraw.Draw(o)
for i,n in enumerate(ns):
    for j,f in enumerate(sorted(Path("moss",n).glob("*.png"))[:3]): o.paste(Image.open(f).convert("RGB").resize((t,t)),(i*t,j*t))
    d.text((i*t+8,8),n,fill="white")
o.save(sys.argv[1],quality=88)
