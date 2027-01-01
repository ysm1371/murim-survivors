"""사용: python3 tools/make-sprites-15c.py <전장> <목책> <혈전 기본> <협곡 기본>"""
import sys
from PIL import Image
OUT='public/assets/custom/'
def sheet(p):
    im=Image.open(p).convert('RGBA'); im.paste((0,0,0,0),(1870,1870,2010,2010))  # 별 워터마크
    return [im.crop((x,y,x+1024,y+1024)) for y in (0,1024) for x in (0,1024)]
def trim(im): return im.crop(im.getchannel('A').point(lambda a:255 if a>24 else 0).getbbox())
def save(k,im,w):
    im=trim(im); im=trim(im.resize((w,round(im.height*w/im.width)),Image.NEAREST)); im.save(OUT+k+'.png'); print(k,*im.size)
def tile(k,im):
    a=trim(im); m=a.width//16; a=a.crop((m,m,a.width-m,a.height-m)).resize((256,256),Image.NEAREST)
    t=Image.new('RGBA',(512,512))
    for i in (0,1):
        for j in (0,1):
            b=a.transpose(Image.FLIP_LEFT_RIGHT) if i else a
            t.paste(b.transpose(Image.FLIP_TOP_BOTTOM) if j else b,(i*256,j*256))
    t.save(OUT+k+'.png')
F,W,B,C=map(sheet,sys.argv[1:5])
for k,im,w in zip(['blood_palisade','blood_fallen_orthodox','blood_fallen_factions','blood_barricade_guard'],F,[108,72,80,108]): save('deco_'+k,im,w)
for k,im,w in zip(['canyon_wall','canyon_barricade','canyon_spikes','canyon_outpost'],W,[104,100,96,100]): save('deco_'+k,im,w)
tile('tile_blood',B[0]); tile('tile_canyon',C[0])
for k,im,w in zip(['blood_patch','blood_stele','blood_tree'],B[1:],[128,84,112]): save('deco_'+k,im,w)
for k,im,w in zip(['canyon_patch','canyon_rock','canyon_pine'],C[1:],[128,96,112]): save('deco_'+k,im,w)
