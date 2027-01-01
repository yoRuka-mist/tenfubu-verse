# 切り札の登場の音: 始まり（手札から出る）〜終わりまでを 1 本に重ねる。山場の時刻は entranceFxRender.ts の ENTRANCE_TIME
import numpy as np,subprocess,os,soundfile as sf
SR=44100; O="D:/Dev/tools/audio-studio-mcp/outputs/"; D="D:/Dev/_wt/claude-cardgame-cardvoice/docs/v2/sound/entrance/"; os.makedirs(D,exist_ok=True)
def load(f):
    x,sr=sf.read(O+f+".wav",always_2d=True); return x/np.abs(x).max()
def hit(f):            # 当たりの頭で切る
    x=load(f); m=np.abs(x).max(1); return x[max(0,int(np.argmax(m>.45))-60):]
def fade(x,a=.005,b=.3):
    x=x.copy(); i=int(a*SR); j=min(len(x),int(b*SR)); x[:i]*=np.linspace(0,1,i)[:,None]; x[-j:]*=np.linspace(1,0,j)[:,None]**1.4; return x
def cut(x,t): return x[:int(t*SR)]
def rate(x,r): i=np.arange(0,len(x)-1,r); return np.stack([np.interp(i,np.arange(len(x)),x[:,c]) for c in (0,1)],1)
def fat(x,k=4): y=.65*x+.35*np.tanh(x*k); return y/np.abs(y).max()
def swell(f,t,p=1.5):   # 山場へ向けて大きくなる
    x=load(f); x=x[:int(t*SR)]; return fade(x*(np.linspace(.08,1,len(x))**p)[:,None],.01,.03)
def mix(name,end,parts,crest=1.3):
    L=int((end+.25)*SR); o=np.zeros((L,2))
    for x,at,g in parts:
        i=int(at*SR); n=min(len(x),L-i); o[i:i+n]+=x[:n]*g
    o=np.tanh(o*crest); o[-int(.35*SR):]*=np.linspace(1,0,int(.35*SR))[:,None]; o=o/np.abs(o).max()*10**(-1.2/20)
    f="D:/Dev/_wt/claude-cardgame-cardvoice/game/public/se/"+("descent_god_aja" if name=="DESCENT" else "entrance_"+name)+".mp3"
    subprocess.run(["ffmpeg","-v","error","-y","-f","f32le","-ar",str(SR),"-ac","2","-i","-","-b:a","160k",f],input=o.astype(np.float32).tobytes(),check=True)
    r=[20*np.log10(np.sqrt((o[int(k*SR):int((k+.1)*SR)]**2).mean())+1e-5) for k in np.arange(0,end+.1,.1)]; print(name,f"{len(o)/SR:.2f}s"," ".join("%d"%v for v in r))
card=fade(cut(rate(load("ent_leaves_v3"),1.9),.45),.01,.25); taiko=hit("title_taiko_v3"); bell=hit("title_bell_v3")
mix("senka",2.42,[(card,0,1.1),(fade(cut(load("ent_leaves_v2"),1.3),.15,.35),.45,1.5),(swell("ent_pillar_v3",.55,2.2),.78,.6),(fat(hit("ent_senka_v2")),1.28,.85),(fade(cut(hit("ent_pillar_v2"),1.15),.005,.5),1.30,.85),(fat(fade(cut(taiko,1.0),.002,.7),5),1.28,.7)])
mix("yoruka",2.68,[(card,0,1.1),(fade(cut(load("ent_mist_v1"),1.6),.25,.4),.45,1.1),(fat(hit("ent_yoruka_v3")),1.23,.95),(fade(cut(rate(bell,.5),.9),.002,.6),1.28,.13),(swell("revive_suck_v3",.72,1.4),1.42,.75),(fade(cut(rate(taiko,.72),.8),.002,.6),2.13,.70),(fade(cut(load("ent_mist_v2"),.55),.02,.45),2.14,.35)])
mix("aja",2.45,[(card,0,1.1),(swell("ent_mist_v2",.85,1.2),.58,.55),(fade(cut(load("ent_tsubu_v2"),.8),.1,.3),.6,.5),(fat(hit("ent_aja_v2")),1.44,.9),(hit("ent_aja_v1"),1.50,.5),(fade(cut(taiko,.8),.002,.6),1.44,.5),(fade(cut(rate(bell,1.3),1.0),.002,.7),1.5,.16)])
mix("god_aja",2.5,[(card,0,1.1),(swell("ent_god_v1",.88,1.3),.57,.7),(fat(hit("ent_god_v3"),2),1.44,.85),(fade(cut(rate(bell,.66),1.2),.002,.9),1.45,.35),(fade(cut(rate(taiko,.8),.9),.002,.7),1.44,.5)])
mix("tsubumaru",2.45,[(card,0,1.1),(fade(cut(load("ent_tsubu_v1"),1.0),.1,.3),.5,.8),(hit("ent_tsubu_v3"),1.40,.9),(fade(cut(rate(load("ent_tsubu_v2")[int(.4*SR):],.8),1.0),.01,.5),1.42,.7),(fade(cut(rate(bell,1.5),.9),.002,.7),1.46,.22)],1.1)
mix("soushippu",2.4,[(card,0,1.1),(fade(cut(load("ent_leaves_v3"),1.0),.1,.15),.5,1.1),(fade(cut(load("ent_soushippu_v3"),.6),.01,.1),.80,.4),(fat(hit("ent_soushippu_v1")),1.34,.8),(fat(hit("ent_soushippu_v2")),1.44,.9),(fade(cut(taiko,.8),.002,.6),1.44,.55),(fade(cut(rate(bell,1.4),.8),.002,.6),1.48,.12)])
# 〈ゴッド〉あじゃの超進化の降臨: 0 で消え始め、2.5 で着地、3.15 で光る
mix("DESCENT",3.85,[(fade(cut(load("ent_glint_v2"),1.0),.05,.7),0,.18),(fade(cut(rate(load("ent_heaven_v1"),.82),3.3),.5,.6),.1,.85),(fade(cut(load("ent_mist_v2"),2.6),.6,.6),.3,.16),(fade(cut(rate(taiko,.7),.9),.004,.7),2.49,.34),(fade(cut(rate(bell,.66),1.2),.003,.9),2.5,.24),(swell("revive_suck_v3",.62,1.8),2.54,.40),(hit("ent_glint_v1"),3.14,.95),(fat(hit("ent_god_v3"),2),3.14,.55),(fade(cut(rate(bell,1.5),1.0),.002,.8),3.15,.25)],1.15)
