import numpy as np,subprocess,os
from env import load,show
SR=44100; O="D:/Dev/tools/audio-studio-mcp/outputs/title_"; D="D:/Dev/_wt/claude-cardgame-cardvoice/docs/v2/sound/title_start"; os.makedirs(D,exist_ok=True); L=int(1.9*SR)
def lay(f,g,at=0.0,fade=1.9,sat=0):
    a=load(O+f); m=np.abs(a).max(1); s=int(np.argmax(m>m.max()*.1)); a=a[max(0,s-44):]; a=a/np.abs(a).max()
    if sat: a=(1-sat)*a+sat*np.tanh(a*5)          # 小さいスピーカーでも太鼓が聞こえるよう、中域の倍音を足す
    a=a[:int(fade*SR)]; n=len(a); k=min(n,int(.5*SR)); a[-k:]*=np.linspace(1,0,k)[:,None]**2; o=np.zeros((L,2)); i=int(at*SR); a=a[:L-i]; o[i:i+len(a)]=a*g; return o
V={"A_太鼓＋拍子木＋鈴":[("taiko_v2.wav",1.0,0,1.5,.35),("hyoshigi_v2.wav",.5,0,.5),("bell_v2.wav",.30,.02,1.9)],
   "B_太鼓＋鈴":[("taiko_v3.wav",1.0,0,1.5,.35),("bell_v1.wav",.34,.03,1.9)],
   "C_拍子木＋鈴":[("hyoshigi_v3.wav",.9,0,.6),("bell_v3.wav",.45,.01,1.9)]}
for n,ls in V.items():
    x=sum(lay(*l) for l in ls); x=np.tanh(x*1.15); x=x/np.abs(x).max()*10**(-1.5/20); f=f"{D}/{n}.mp3"
    subprocess.run(["ffmpeg","-v","error","-y","-f","f32le","-ar",str(SR),"-ac","2","-i","-","-b:a","160k",f],input=x.astype(np.float32).tobytes(),check=True); show(f)
