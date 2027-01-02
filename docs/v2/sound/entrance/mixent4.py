# ルイ・ユーの登場の音。狐火 0.70・0.89・1.08、刻印 1.18、大きな狐火 1.76、弾ける 2.36。先の音は mixent.py と同じ
import io
src=io.open("D:/Dev/_wt/claude-cardgame-cardvoice/docs/v2/sound/entrance/mixent.py",encoding="utf-8").read(); exec(src[:src.index('mix("senka"')])
air=load("foxfire_volley_tex_v1")[int(.04*SR):]
parts=[(card,0,1.1)]
for at,r,g in ((.70,1.0,.30),(.89,1.16,.34),(1.08,1.34,.39)):   # ボッ・ボッ・ボッ（少しずつ高く・大きく）
    parts+=[(fat(fade(cut(rate(hit("st_ignite_v3"),r),.55),.002,.4)),at,g),(fade(cut(rate(air,r),.28),.002,.2),at,g*.45)]
parts+=[(fade(cut(load("wa_seal_rise_tex_v1")[int(.2*SR):],.85),.08,.35),1.16,.42),(fade(cut(rate(bell,1.0),.8),.002,.6),1.47,.13),
 (swell("ent_pillar_v3",.34,2.0),1.44,.6),
 (fat(hit("ent_pillar_v2")),1.74,.95),(fade(cut(load("foxfire_boom_v1"),.8),.002,.4),1.75,.45),(fade(cut(load("mc_flame_v2"),.62),.05,.2),1.80,.42),
 (fat(hit("spore_burst_tex_v1")),2.35,.75),(fade(cut(load("foxfire_boom_v2"),.6),.002,.35),2.35,.55),(fade(cut(load("ent_glint_v1"),.95),.01,.6),2.38,.34),(fade(cut(rate(air,.9),.5),.002,.35),2.37,.30)]
mix("ruiyu",3.0,parts,1.05)
