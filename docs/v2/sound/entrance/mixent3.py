# 盞華（2.28 から家紋が燃える）と、あじゃ（2.00 からひび・2.13 から氷の家紋が砕ける）の登場の音。先の音は mixent.py と同じ
import io
src=io.open("D:/Dev/_wt/claude-cardgame-cardvoice/docs/v2/sound/entrance/mixent.py",encoding="utf-8").read(); exec(src[:src.index('mix("senka"')])
mix("senka",3.1,[(card,0,1.1),(fade(cut(load("ent_leaves_v2"),1.3),.15,.35),.45,1.5),(swell("ent_pillar_v3",.55,2.2),.78,.6),(fat(hit("ent_senka_v2")),1.28,.85),(fade(cut(hit("ent_pillar_v2"),1.15),.005,.5),1.30,.85),(fat(fade(cut(taiko,1.0),.002,.7),5),1.28,.7),
 (fade(cut(load("mc_flame_v2"),.75),.06,.45),2.27,.42),(fade(cut(rate(load("raw_fuse_sizzle_v2")[int(.15*SR):],.72),.75),.10,.45),2.28,.26),(fade(cut(load("mc_ignite_v1"),.8),.02,.4),2.24,.34)])
mix("aja",3.18,[(card,0,1.1),(swell("ent_mist_v2",.85,1.2),.58,.55),(fade(cut(load("ent_tsubu_v2"),.8),.1,.3),.6,.5),(fat(hit("ent_aja_v2")),1.44,1.05),(hit("ent_aja_v1"),1.50,.5),(fade(cut(taiko,.8),.002,.6),1.44,.5),(fade(cut(rate(bell,1.3),1.0),.002,.7),1.5,.16),
 (fade(cut(load("mc_glass_crack_v2"),.4),.002,.2),1.99,.40),(fade(cut(load("ice_crack_tex_v3"),.5),.002,.25),2.02,.35),
 (fat(fade(cut(load("ice_break_tex_v1"),1.0),.002,.6)),2.13,.42),(fade(cut(load("mc_glass_shatter_v4"),1.0),.002,.5),2.20,.40),(fade(cut(rate(load("mc_glass_shatter_v1"),1.25),.8),.002,.5),2.42,.26),(fade(cut(rate(taiko,1.25),.4),.002,.3),2.13,.22),(fade(cut(rate(bell,1.9),.8),.002,.6),2.30,.08)],1.9)
