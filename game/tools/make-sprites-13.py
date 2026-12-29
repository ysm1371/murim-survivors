"""STEP 13 에셋 가공. 사용: python3 tools/make-sprites-13.py <영천 우물 시안(좌: 활성, 우: 고갈)>
 - 우물: public/assets/custom/well_active.png / well_empty.png (NEAREST, 투명 배경, 발바닥 정렬)
 - 낙하형 시트: 착지선이 프레임 높이의 0.96이 되도록 아래 여백 자르기 (규칙 A)
 - flame-slash: sword-slash의 베는 프레임(1~6)만 적금 화염색으로 재채색
npm run fx 를 다시 돌리면 fx.json이 덮이므로 이 스크립트를 다시 실행한다."""
import json, sys
import numpy as np
from scipy import ndimage
from PIL import Image, ImageDraw

FX, OUT, META = 'public/assets/fx', 'public/assets/custom', 'src/data/fx.json'
meta = json.load(open(META))

# 1. 낙하형 시트 (이미 잘랐으면 건너뜀)
for name, extra in [('lightning-strike', {'from': 10, 'to': 33, 'fps': 30}), ('flame-pillar', {})]:
    m = meta[name]
    h = round(m['py'] / 0.96)
    if m['h'] > h:
        im = Image.open(f'{FX}/{name}.png').convert('RGBA')
        cols, rows = im.width // m['w'], im.height // m['h']
        out = Image.new('RGBA', (im.width, rows * h))
        for r in range(rows):
            out.paste(im.crop((0, r * m['h'], cols * m['w'], r * m['h'] + h)), (0, r * h))
        out.save(f'{FX}/{name}.png')
        m['h'] = h
    m.update(extra)

# 2. 화염 도기: 밝기 → 적색~금색~백금 (준비 동작 프레임 0은 버림)
src, m = Image.open(f'{FX}/sword-slash.png').convert('RGBA'), meta['sword-slash']
cols = src.width // m['w']
stops = [(0, (110, 8, 0)), (70, (215, 40, 0)), (140, (255, 112, 0)), (205, (255, 196, 40)), (255, (255, 250, 215))]
def grad(v):
    for (a, ca), (b, cb) in zip(stops, stops[1:]):
        if v <= b:
            return tuple(round(x + (y - x) * (v - a) / (b - a)) for x, y in zip(ca, cb))
    return stops[-1][1]
sheet = Image.new('RGBA', (6 * m['w'], m['h']))
for k, i in enumerate(range(1, 7)):
    x, y = i % cols * m['w'], i // cols * m['h']
    frame = src.crop((x, y, x + m['w'], y + m['h']))
    frame.putdata([(*grad(min(255, int(0.25 * r + 0.55 * g + 0.2 * b) + 25)), min(255, int(a * 1.25))) if a else (0, 0, 0, 0)
                   for r, g, b, a in list(frame.getdata())])
    sheet.paste(frame, (k * m['w'], 0))
sheet.save(f'{FX}/flame-slash.png')
# px, py = 초승달 호의 중심(회전축)
meta['flame-slash'] = {'w': m['w'], 'h': m['h'], 'px': 55, 'py': 68, 'loop': False, 'fps': 24}
json.dump(meta, open(META, 'w'), separators=(',', ':'))

# 3. 영천 우물
art = Image.open(sys.argv[1]).convert('RGBA')
halves = [art.crop((0, 0, art.width // 2, art.height)), art.crop((art.width // 2, 0, art.width, art.height))]
def cut(im):
    # 가장자리에서 이어진 흰 배경만 투명 처리 (물 위 흰 반짝임은 유지)
    if im.getpixel((0, 0))[3]:
        key = (255, 0, 255, 255)
        for p in [(0, 0), (im.width - 1, 0), (0, im.height - 1), (im.width - 1, im.height - 1)]:
            if im.getpixel(p) != key:
                ImageDraw.floodfill(im, p, key, thresh=60)
        im.putdata([(0, 0, 0, 0) if p == key else p for p in im.getdata()])
    # 본체(가장 큰 덩어리) 옆·아래에 떨어진 잡티 제거. 위쪽 반짝임은 남김
    alpha = np.array(im)[:, :, 3] > 40
    lab, n = ndimage.label(alpha)
    main = lab == 1 + np.argmax(ndimage.sum(alpha, lab, range(1, n + 1)))
    ys, xs = np.nonzero(main)
    keep = np.zeros_like(alpha)
    keep[:ys.max() + 1, xs.min():xs.max() + 1] = True
    px = np.array(im)
    px[~(keep & alpha)] = 0
    im = Image.fromarray(px)
    return im.crop(im.getbbox())
parts = [cut(h) for h in halves]
k = 72 / parts[1].width
parts = [p.resize((round(p.width * k), round(p.height * k)), Image.NEAREST) for p in parts]
W, H = max(p.width for p in parts), max(p.height for p in parts)
for p, name in zip(parts, ['well_active', 'well_empty']):
    c = Image.new('RGBA', (W, H))
    c.paste(p, ((W - p.width) // 2, H - p.height))
    c.save(f'{OUT}/{name}.png')
    print(name, c.size)
