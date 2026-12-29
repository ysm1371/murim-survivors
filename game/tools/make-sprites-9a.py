# STEP 9-A 시안 가공. 사용: python3 tools/make-sprites-9a.py <시안 폴더>  (원본은 이미 투명 배경)
import sys, glob, numpy as np
from PIL import Image
from scipy import ndimage as nd
SRC, OUT = sys.argv[1], 'public/assets/custom'

def load(n):
    a = np.array(Image.open(glob.glob(f'{SRC}/**/{n}.png', recursive=True)[0]).convert('RGBA'))
    h, w = a.shape[:2]
    a[int(h * .9):, int(w * .92):, 3] = 0  # 우하단 워터마크
    return a

def crop(a, t=8):
    ys, xs = np.nonzero(a[..., 3] > t)
    return Image.fromarray(a[ys.min():ys.max() + 1, xs.min():xs.max() + 1])

def save(name, im, w=None, h=None, how=Image.NEAREST):
    k = min(w / im.width if w else 9e9, h / im.height if h else 9e9)
    im.resize((max(1, round(im.width * k)), max(1, round(im.height * k))), how).save(f'{OUT}/{name}.png', optimize=True)

def pieces(a, n):
    lab, _ = nd.label(a[..., 3] > 40)
    ids = sorted(range(1, lab.max() + 1), key=lambda i: -(lab == i).sum())[:n]
    boxes = nd.find_objects(lab)
    ids.sort(key=lambda i: (boxes[i - 1][0].start > a.shape[0] * .45, boxes[i - 1][1].start))
    out = []
    for i in ids:
        f = a.copy(); f[~nd.binary_dilation(lab == i, iterations=2), 3] = 0; out.append(crop(f))
    return out

panel, button, bar, circle, gear, bubble = pieces(load('1798311251131'), 6)
save('ui_panel', panel, w=192); save('ui_button', button, h=64); save('ui_bar', bar, h=32)
save('ui_circle', circle, w=128, h=128); save('ui_gear', gear, w=64, h=64); save('ui_bubble', bubble, w=48)

q = load('1798311259071'); h, w = q.shape[:2]
part = lambda a, x0, y0, x1, y1: a[int(y0 * h):int(y1 * h), int(x0 * w):int(x1 * w)]
# 잔디: 가장자리를 반 칸 밀어낸 사본과 섞어 이음새 제거
g = np.array(crop(part(q, 0, 0, .52, .52), 200).convert('RGB').resize((256, 256), Image.NEAREST), float)
r = np.roll(g, (128, 128), (0, 1))
d = np.minimum(np.arange(256), 255 - np.arange(256)) / 48
m = np.clip(np.minimum.outer(d, d), 0, 1)[..., None]
Image.fromarray((g * m + r * (1 - m)).astype(np.uint8)).save(f'{OUT}/tile_bamboo.png')
save('deco_dirt', crop(part(q, .5, 0, 1, .52)), w=128)
save('deco_tomb', crop(part(q, 0, .5, .5, 1)), w=56)
save('deco_grove', crop(part(q, .5, .5, 1, 1)), w=96)

# 발광 이펙트: 원본 알파 유지, 곱해진 알파(premultiplied)로 축소해 흰 테두리 방지
e = load('1798311265536')
for name, box in [('vfx_slash', (0, 0, .5, .5))]:
    save(name, crop(part(e, *box), 3), w=192, h=192, how=Image.LANCZOS)
