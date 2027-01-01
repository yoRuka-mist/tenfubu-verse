# yoRuka の斬撃と超進化の音。時刻は entranceFxRender.ts（DARK_CUT 0.38 で斬り 0.70 で切れる / SPACE_CUT 0.16〜0.78 に 13 太刀、1.10 で砕ける / SHADOW_SEA 1.45 で水面を割る）
import io
src=io.open("D:/Dev/_wt/claude-cardgame-cardvoice/docs/v2/sound/entrance/mixent.py",encoding="utf-8").read()
exec(src[:src.index("card=fade(")].replace('("descent_god_aja" if name=="DESCENT" else "entrance_"+name)','name'))
taiko=hit("title_taiko_v3"); bell=hit("title_bell_v3"); steel=hit("ent_yoruka_v3"); boom=load("space_shatter_v1")
def swish(f,a,b): x=load(f); return fade(x[int(a*SR):int(b*SR)],.004,.06)
S=[swish("space_slashes_v2",.05,.38),swish("space_slashes_v2",.40,.72),swish("space_slashes_v2",.80,1.12),swish("space_slashes_v2",1.20,1.52),swish("space_slashes_v2",1.58,1.92),swish("space_slashes_v1",.20,.60),swish("space_slashes_v3",1.40,1.80)]
def pan(x,p): return x*np.array([min(1,1-p),min(1,1+p)])
# 闇の一太刀: 霞が寄る → 鋼の一閃と重い低音 → 切れる時にもう一度
mix("cut_dark",1.35,[(swell("revive_suck_v3",.36,1.8),.0,.45),(fat(steel),.31,1.0),(fat(fade(cut(rate(taiko,.66),.9),.002,.7),5),.36,.95),(rate(S[0],.72),.33,.6),(fade(cut(rate(steel,1.5),.3),.002,.2),.685,.42),(fade(cut(load("ent_mist_v2"),.6),.02,.5),.70,.35)])
# 次元斬: 速い太刀が重なる → 静止（鈴だけ残る）→ 空間が砕ける
cuts=[(pan(rate(S[i%7],[1.0,1.22,.88,1.1,1.32,.95][i%6]),(-.6,.5,-.2,.6,0,-.45,.3)[i%7]),.16+.052*i-.05,.62+.03*i) for i in range(12)]
mix("cut_space",2.05,[(fade(cut(load("ent_mist_v1"),1.0),.1,.3),0,.35),*cuts,(fat(steel),.72,.85),(fade(cut(rate(bell,1.6),.5),.002,.35),.80,.14),(fat(fade(cut(boom,.95),.002,.6),3),1.09,1.05),(fade(cut(rate(load("ent_glint_v1"),.8),.7),.002,.5),1.12,.30),(fat(fade(cut(rate(taiko,.6),.9),.002,.7),5),1.09,.8)])
# 影の海: 沈む → 黒い波が寄せる → 水面を割る → 滴る → 引いていく
mix("emerge_yoruka",3.2,[(fade(cut(load("ent_mist_v2"),.8),.05,.5),0,.4),(fade(cut(load("shadow_sea_v3"),3.1),.3,.8),.15,.62),(swell("revive_suck_v3",.5,2.0),.95,.45),(fat(fade(cut(load("sea_emerge_v3"),1.7),.005,.9),2),1.33,1.0),(fat(fade(cut(rate(taiko,.6),1.1),.003,.8),5),1.44,.9),(fade(cut(load("sea_emerge_v1")[int(.9*SR):],1.2),.1,.7),2.0,.45),(fade(cut(rate(bell,.5),1.2),.003,.9),2.22,.18)],1.2)
