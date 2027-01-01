"""描き直した絵（線・形）に、元の絵の光と色（ぼけた成分）を移す。python grade.py <出力> <ぼかし> <細部の強さ>"""
import sys; sys.path.insert(0,'C:/Dev/tools/codex_image')
import cv2, numpy as np, denoise
from PIL import Image
out,sig,det=sys.argv[1],float(sys.argv[2]),float(sys.argv[3])
new=denoise.clean(Image.open('raw/out1.png').convert('RGB')).convert('RGB'); N=new.width
src=Image.open('D:/Dev/assets/天下布舞 素材/02_あじゃ_進化4.png').convert('RGB').resize((N,N),Image.LANCZOS)
lab=lambda i:cv2.cvtColor(np.float32(i)/255,cv2.COLOR_RGB2LAB)
a,b=lab(new),lab(src)
# 右下の透かしは、まわりの色で埋めてから使う
m=np.zeros((N,N),np.uint8); cv2.circle(m,(int(.944*N),int(.944*N)),int(.04*N),255,-1)
b=lab(cv2.inpaint(np.uint8(src),m,9,cv2.INPAINT_TELEA))
# 輪郭をまたがない平均（ガイド = 描き直しの明るさ）。またぐと線のまわりに光がにじむ
g=a[...,0]/100
def gf(x,r,eps=.004):
    k=(r,r); mg,mx=cv2.blur(g,k),cv2.blur(x,k); c=cv2.blur(g*x,k)-mg*mx; v=cv2.blur(g*g,k)-mg*mg; A=c/(v+eps); B=mx-A*mg; return cv2.blur(A,k)*g+cv2.blur(B,k)
r=int(sig)*2+1; o=np.empty_like(a)
for c in range(3):
    lowA,lowB=gf(a[...,c],r),gf(b[...,c],r); o[...,c]=lowB+(a[...,c]-lowA)*det
im=np.uint8(np.clip(cv2.cvtColor(np.float32(o),cv2.COLOR_LAB2RGB),0,1)*255+.5); Image.fromarray(im).save(out)
