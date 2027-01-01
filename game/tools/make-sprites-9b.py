"""STEP 9-B 동굴 오브젝트. 사용: python3 tools/make-sprites-9b.py <2x2 시트.png>"""
import sys
from PIL import Image
im = Image.open(sys.argv[1]).convert('RGBA')
im.paste((0, 0, 0, 0), (1878, 1865, 2048, 2048))  # 우하단 별 워터마크 제거
for name, x, y, size in [('tile_cave', 0, 0, 256), ('prop_rack', 1024, 0, 112), ('prop_shelf', 0, 1024, 112), ('prop_board', 1024, 1024, 112)]:
    c = im.crop((x, y, x + 1024, y + 1024))
    c = c.crop(c.getchannel('A').point(lambda v: 255 if v > 40 else 0).getbbox())
    if name == 'tile_cave': c = c.crop((8, 8, c.width - 8, c.height - 8)).convert('RGB').resize((size, size), Image.NEAREST)
    else:
        c.thumbnail((size, size), Image.NEAREST)
    c.save(f'public/assets/custom/{name}.png'); print(name, c.size)
