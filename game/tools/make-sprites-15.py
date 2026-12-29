# 사용: python3 tools/make-sprites-15.py <3프레임 공격 시안.png>
# 셀 72x48 (hero_run과 같은 높이·배율·바닥선, 칼끝이 잘리지 않게 폭만 넓힘). 발 중심 = 셀 가운데
import sys
from PIL import Image
src = Image.open(sys.argv[1]).convert('RGBA')
src.putalpha(src.getchannel('A').point(lambda a: 255 if a > 127 else 0))
CW, CH, BODY = 72, 48, 40
src.paste((0, 0, 0, 0), (0, 1114, src.width, src.height))  # 발밑 아래 잡티 제거
parts = [src.crop((a, 0, b, src.height)) for a, b in ((0, 870), (870, 1815), (1815, src.width))]
boxes = [p.getbbox() for p in parts]
k = BODY / (boxes[1][3] - boxes[1][1])
sheet = Image.new('RGBA', (CW * 3, CH))
for i, (p, b) in enumerate(zip(parts, boxes)):
    feet = p.crop((0, b[3] - 40, p.width, b[3])).getbbox()
    cx = (feet[0] + feet[2]) / 2
    c = p.crop(b)
    c = c.resize((round(c.width * k), round(c.height * k)), Image.NEAREST)
    x = round(CW / 2 - (cx - b[0]) * k)
    assert x >= 0 and x + c.width <= CW, (i, x, c.width)
    sheet.paste(c, (i * CW + x, CH - c.height), c)
sheet.save('public/assets/custom/hero_attack.png')
