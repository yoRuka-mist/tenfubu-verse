# まささん（モアイ 1.00 で落ち始め・1.42 で突き刺さり・1.68 で爆発）と、ユウリ-NT（水柱 1.12 で上がり・2.06 で弾ける）の登場の音
import io
src=io.open("D:/Dev/_wt/claude-cardgame-cardvoice/docs/v2/sound/entrance/mixent.py",encoding="utf-8").read(); exec(src[:src.index('mix("senka"')])
slam=hit("moai_fall_v3"); rush=fade(rate(slam[:int(.9*SR)],1.25)[::-1].copy(),.25,.02)   # 突き刺さる音を逆さにして、迫ってくる風に
mix("masasan",2.95,[(card,0,1.1),(fade(cut(load("ent_mist_v1"),1.0),.2,.3),.5,.55),(rush,1.42-len(rush)/SR,.8),(fat(fade(cut(slam,.5),.002,.25)),1.41,.85),(fat(fade(cut(rate(taiko,.62),.5),.002,.3),5),1.41,.75),(swell("revive_suck_v3",.24,1.2),1.43,.35),
 (fat(fade(cut(hit("moai_blast_v2"),1.45),.002,.9),5),1.67,1.25),(fat(fade(cut(rate(taiko,.5),1.1),.002,.8),6),1.67,1.0),(fade(cut(load("moai_blast_v2")[int(1.2*SR):],1.1),.15,.7),2.0,.4)],1.5)
mix("yuri_nt",2.75,[(card,0,1.1),(fade(cut(rate(load("water_spiral_v3"),.8),1.0),.4,.3),.45,.55),(fat(hit("water_burst_v3")[:int(.5*SR)]),1.11,.55),(fade(cut(load("water_spiral_v3"),1.0),.05,.06),1.10,1.0),(swell("revive_suck_v3",.30,1.6),1.76,.45),
 (fat(fade(cut(hit("water_burst_v1"),.95),.002,.6)),2.05,1.2),(fade(cut(rate(taiko,.8),.6),.002,.45),2.05,.45),(fade(cut(rate(bell,1.6),.7),.002,.5),2.08,.14)],1.3)
