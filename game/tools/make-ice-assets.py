# v1.4.0 북해 빙원 에셋 가공: python3 tools/make-ice-assets.py <원본 PNG 폴더>
import sys
from PIL import Image
src, out = sys.argv[1], 'public/assets/custom'
load = lambda n: Image.open(f'{src}/{n}.png')

bg = load(1798510100141).convert('RGB')
w, h = bg.size  # 640:1080 중앙 크롭 후 축소
cw, ch = min(w, round(h * 640 / 1080)), min(h, round(w * 1080 / 640))
x, y = (w - cw) // 2, (h - ch) // 2
bg.crop((x, y, x + cw, y + ch)).resize((640, 1080), Image.LANCZOS).save(f'{out}/bg_map3.png', optimize=True)

t = load(1798510097296).convert('RGB')
# 우하단 별 워터마크: 바로 왼쪽의 설원 조각을 부드러운 가장자리로 덮는다
from PIL import ImageDraw, ImageFilter
box = (1780, 1780, 2000, 2000)
patch = t.crop((box[0] - 320, box[1], box[2] - 320, box[3]))
mask = Image.new('L', patch.size, 0)
ImageDraw.Draw(mask).rectangle((20, 20, 200, 200), fill=255)
t.paste(patch, box[:2], mask.filter(ImageFilter.GaussianBlur(7)))
t.resize((512, 512), Image.NEAREST).save(f'{out}/tile_ice.png', optimize=True)

def split(n, cols, rows, items):
    im = load(n).convert('RGBA')
    a = im.getchannel('A').point(lambda v: 0 if v < 24 else v)
    a.paste(0, (2320, 1490, 2450, 1610))  # 우하단 별 워터마크 제거
    im.putalpha(a)
    cw, ch = im.width // cols, im.height // rows
    for i, (key, width) in enumerate(items):
        c = im.crop((i % cols * cw, i // cols * ch, (i % cols + 1) * cw, (i // cols + 1) * ch))
        c = c.crop(c.getchannel('A').getbbox())
        c = c.resize((width, round(c.height * width / c.width)), Image.NEAREST)
        c = c.crop(c.getchannel('A').getbbox())
        c.save(f'{out}/{key}.png', optimize=True)
        print(key, c.size)

split(1798510096074, 3, 2, [('deco_ice_pine', 112), ('deco_ice_crystal', 96), ('deco_ice_stele', 84),
                            ('deco_ice_patch', 128), ('brazier_lit', 64), ('brazier_dim', 64)])
split(1798510088328, 2, 2, [('deco_ice_cliff_h', 140), ('deco_ice_crack_h', 140),
                            ('deco_ice_cliff_d', 116), ('deco_ice_crack_d', 116)])
