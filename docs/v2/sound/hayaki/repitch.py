# 「疾きこと」の A 案の、最初の「はやきこと」だけ高さの動きを直す（ほかは元の波形のまま）
import parselmouth,numpy as np,soundfile as sf
from parselmouth.praat import call
P="F:/DevMedia/tenfubu_voice/phantom/pick/"; x,sr=sf.read(P+"setsuna-hayaki-b-4.wav"); snd=parselmouth.Sound(x,sr)
V={"A2":[(.05,238),(.13,262),(.20,300),(.245,302),(.32,258),(.56,216),(.66,203),(.77,199),(.90,188)],
   "A3":[(.05,236),(.13,262),(.20,284),(.32,288),(.56,284),(.66,276),(.77,270),(.90,248)]}
for k,pts in V.items():
    m=call(snd,"To Manipulation",.005,120,600); t=call(m,"Extract pitch tier"); call(t,"Remove points between",0,1.1)
    for a,h in pts: call(t,"Add point",a,h)
    call([m,t],"Replace pitch tier"); y=call(m,"Get resynthesis (overlap-add)").values[0][:len(x)]
    c=int(1.08*sr); n=int(.02*sr); w=np.ones(len(x)); w[c:]=0; w[c-n:c]=np.linspace(1,0,n); z=y*w+x*(1-w)
    o=f"setsuna-hayaki-{k}.wav"; sf.write(P+o,z,sr); print(o,np.abs(z).max())
