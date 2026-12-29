import sys
from PIL import Image, ImageChops, ImageDraw
src=sys.argv[1]; out='public/assets/custom/'
def matte(im):
    im=im.convert('RGB'); bg=im.getpixel((8,8)); px=[]
    for p in im.getdata():
        d=max(abs(p[i]-bg[i]) for i in range(3)); a=min(1,max(0,(d-16)/70))
        px.append(tuple(int(min(255,max(0,(p[i]-bg[i]*(1-a))/a))) for i in range(3))+(int(a*255),) if a else (0,0,0,0))
    o=Image.new('RGBA',im.size); o.putdata(px)
    return o.crop(o.getchannel('A').point(lambda v:255 if v>24 else 0).getbbox())
s=Image.open(src+'/1798340202225.png')
for name,box,w in [('fx_palm',(0,0,1024,1024),192),('fx_ring',(1024,0,2048,1024),192),('fx_dash',(0,1100,1020,1900),192),('fx_sword',(1030,1200,2048,1780),96)]:
    m=matte(s.crop(box)); m.resize((w,round(w*m.height/m.width)),Image.LANCZOS).save(out+name+'.png'); print(name,w,round(w*m.height/m.width))
s=Image.open(src+'/1798339885931.png').crop((1230,1330,1840,1760)).convert('RGB')
f=s.copy()
for c in [(0,0),(f.width-1,0),(0,f.height-1),(f.width-1,f.height-1)]: ImageDraw.floodfill(f,c,(255,0,255),thresh=42)
a=Image.new('L',f.size); a.putdata([0 if p==(255,0,255) else 255 for p in f.getdata()])
s.putalpha(a); s=s.crop(a.getbbox()).resize((11,round(11*s.crop(a.getbbox()).height/s.crop(a.getbbox()).width)),Image.NEAREST)
c=Image.new('RGBA',(16,16)); c.paste(s,((16-s.width)//2,(16-s.height)//2)); c.crop((0,0,16,11)).save(out+'item_silver.png')
