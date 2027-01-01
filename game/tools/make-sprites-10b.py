"""STEP 10-B. 사용: python3 tools/make-sprites-10b.py <암벽 시안> <가구 시안>"""
import sys
from PIL import Image, ImageDraw
O='public/assets/custom/'
im=Image.open(sys.argv[1]).convert('RGB').resize((2576,1449))
# 별 워터마크: 두 칸 왼쪽의 같은 석재 타일로 덮음
im.paste(im.crop((2090,1280,2220,1400)),(2414,1280))
# 윗부분을 줄이고, 바닥 타일 두 줄(주기 250px)을 반복해 아래로 연장
room=Image.new('RGB',(2576,1610))
room.paste(im.crop((0,250,2576,1325)),(0,0))
for y in range(1075,1610,250): room.paste(im.crop((0,1075,2576,1325)),(0,y))
room.resize((1280,800),Image.NEAREST).save(O+'bg_cave_wall.png')
s=Image.open(sys.argv[2]).convert('RGBA'); W,H=s.size
# 시안에 투명 배경이 이미 있어 알파 기준으로 자름 (불투명 흰 배경이면 flood-fill 필요)
assert s.getpixel((5,5))[3]==0
for name,box in [('prop_rack',(0,0,.5,.47)),('prop_shelf',(.5,0,1,.47)),('prop_board',(0,.52,.5,1))]:
    c=s.crop((int(box[0]*W),int(box[1]*H),int(box[2]*W),int(box[3]*H)))
    c=c.crop(c.getchannel('A').point(lambda v:255 if v>40 else 0).getbbox())
    c=c.resize((round(c.width*80/c.height),80),Image.NEAREST); c.save(O+name+'.png'); print(name,c.size)
