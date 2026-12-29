#!/usr/bin/env python3
"""코스튬 초상화·모션 시트 생성: python3 tools/make-costumes.py <초상화 2x2 png>"""
import sys
from PIL import Image, ImageDraw
A='public/assets/custom/'; N=Image.NEAREST
KEYS=['demonic','orthodox','assassin','hermit']
# 의복 어두움→밝음, 띠·머리끈, 검날
PAL={'demonic':([(22,16,18),(48,24,28),(84,36,40)],(170,28,40),(150,40,48)),
 'orthodox':([(130,160,176),(200,220,224),(244,248,244)],(52,104,170),(176,224,206)),
 'assassin':([(16,18,32),(30,34,54),(52,58,86)],(74,50,100),(132,142,158)),
 'hermit':([(30,26,24),(54,48,42),(86,76,64)],(90,66,48),(196,204,208))}
def skin(p): r,g,b,a=p; return a>0 and r>170 and 100<g<215 and 60<b<180 and r-b>50
def face(f):
    """가장 큰 살색 덩어리 = 얼굴"""
    px=f.load(); left={(x,y) for y in range(f.height) for x in range(f.width) if skin(px[x,y])}; best=[]
    while left:
        stack=[left.pop()]; blob=[]
        while stack:
            x,y=stack.pop(); blob.append((x,y))
            for n in [(x+i,y+j) for i in (-2,-1,0,1,2) for j in (-1,0,1)]:
                if n in left: left.remove(n); stack.append(n)
        if len(blob)>len(best): best=blob
    if not best: return None
    xs,ys=zip(*best); return min(xs),min(ys),max(xs),max(ys)
def recolor(f,k):
    cloth,sash,blade=PAL[k]; out=f.copy(); px=out.load(); fc=face(f)
    for y in range(f.height):
        for x in range(f.width):
            r,g,b,a=px[x,y]; v=(r+g+b)/3
            if not a or skin((r,g,b,a)) or v<22: continue
            head=fc and y<fc[1]+2
            if r>80 and r>g*1.8 and r>b*1.5: c=sash
            elif v>110 and b>=r-10: c=tuple(int(t*min(1.2,v/180)) for t in blade)
            elif v<100 and b>=r-4 and not head: c=cloth[0 if v<38 else 1 if v<60 else 2]
            else: continue
            px[x,y]=tuple(min(255,t) for t in c)+(a,)
    return out
def dress(f,k,i):
    out=recolor(f,k); fc=face(f)
    if not fc: return out
    x0,y0,x1,y1=fc; cx=(x0+x1)//2; w=i%2; d=ImageDraw.Draw(out); back=Image.new('RGBA',f.size); b=ImageDraw.Draw(back); ink=(16,14,18,255)
    if k=='demonic':
        for sx in (cx-6,cx+4): d.rectangle([sx,y1+2,sx+3,y1+4],fill=(70,68,74,255),outline=ink)
    elif k=='assassin':
        d.pieslice([x0-3,y0-7,x1+3,y0+7],180,360,fill=(30,32,48,255),outline=ink)
        d.rectangle([x0-3,y0,x0-1,y1+1],fill=(30,32,48,255))
        px=out.load()
        for y in range(y0+(y1-y0)*2//3,y1+2):
            for x in range(x0,x1+1):
                if px[x,y][3]: px[x,y]=(30,32,48,255)
        b.polygon([(cx-2,y1+1),(x0-10,y1-1+w),(x0-12,y1+3-w),(cx-3,y1+4)],fill=(74,50,100,255),outline=ink)
    elif k=='hermit':
        b.polygon([(cx-2,y1+1),(x0-9-w,y1+14),(x0-4,y1+12+w),(x0-2,y1+17),(cx+4,y1+13)],fill=(38,34,32,255),outline=ink)
        d.rectangle([x0,y0+2,x1,y0+4],fill=(96,62,46,255))
        d.polygon([(x0-7,y0+2),(cx,y0-7),(x1+7,y0+2)],fill=(170,128,74,255),outline=ink)
        d.line([(cx,y0-6),(cx-5,y0+1)],fill=(120,88,52,255))
    back.alpha_composite(out); return back
def sheet(name,cw,k,dst):
    im=Image.open(A+name+'.png').convert('RGBA'); out=Image.new('RGBA',im.size)
    for i in range(im.width//cw):
        out.paste(dress(im.crop((i*cw,0,(i+1)*cw,im.height)),k,i),(i*cw,0))
    out.save(A+dst+'.png')
for k in KEYS:
    for n,cw in [('run',48),('jump',48),('dash',48),('attack',72),('hurt',48)]: sheet('hero_'+n,cw,k,f'hero_{k}_{n}')
    sheet('hero_eq_0',48,k,f'hero_{k}_idle')
src=Image.open(sys.argv[1]).convert('RGBA'); W,H=src.size
for n,k in enumerate(KEYS):
    q=src.crop((n%2*W//2,n//2*H//2,(n%2+1)*W//2,(n//2+1)*H//2)); px=q.load()
    if px[2,2][3]: ImageDraw.floodfill(q,(2,2),(0,0,0,0),thresh=24); px=q.load()
    if k=='hermit':  # 우하단 마름모 워터마크 제거 (원본 크기 비율 좌표)
        cx,cy,rad=int(W*.944)-W//2,int(H*.944)-H//2,int(W*.032)
        for y in range(cy-rad,cy+rad):
            for x in range(cx-rad,cx+rad):
                if abs(x-cx)+abs(y-cy)<=rad:
                    r,g,b,a=px[x,y]
                    if a and (r+g+b)/3>70: px[x,y]=(48,46,44,a)
    q=q.crop(q.getchannel('A').point(lambda v:255 if v>128 else 0).getbbox()); s=192/max(q.size); q=q.resize((round(q.width*s),round(q.height*s)),N)
    c=Image.new('RGBA',(192,192)); c.paste(q,((192-q.width)//2,192-q.height)); c.save(A+f'portrait_{k}.png')
