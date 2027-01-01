# 원본 시안 → 게임용 도트 시트. 사용: python3 tools/make-sprites.py <시안 폴더>
import sys, glob, numpy as np
from PIL import Image
from scipy import ndimage as nd
SRC, OUT = sys.argv[1], 'public/assets/custom'
NEAR = Image.NEAREST

def load(num):
    a = np.array(Image.open(glob.glob(f'{SRC}/*/{num}.png')[0]).convert('RGBA'))
    a[..., 3] = np.where(a[..., 3] > 110, 255, 0)
    # 우하단 워터마크(작은 덩어리) 제거
    lab, n = nd.label(a[..., 3] > 0)
    H, W = lab.shape
    for i, sl in enumerate(nd.find_objects(lab), 1):
        if (sl[1].start + sl[1].stop) / 2 > W * .88 and (sl[0].start + sl[0].stop) / 2 > H * .84 and (lab[sl] == i).sum() < W * H * .003:
            a[sl][lab[sl] == i, 3] = 0
    return a

def crop(a):
    ys, xs = np.nonzero(a[..., 3])
    return a[ys.min():ys.max() + 1, xs.min():xs.max() + 1]

def frames(a, rows):
    """rows=[행별 프레임 수]. 큰 덩어리 N개를 프레임으로, 조각은 가장 가까운 프레임에 붙임"""
    n = sum(rows)
    lab, _ = nd.label(nd.binary_dilation(a[..., 3] > 0, iterations=4))
    ids, size = np.unique(lab[lab > 0], return_counts=True)
    main = ids[np.argsort(size)[::-1][:n]]
    assert len(main) == n, '프레임 수 부족'
    cen = {i: np.array(nd.center_of_mass(lab == i)) for i in ids}
    owner = {i: min(main, key=lambda m: np.linalg.norm(cen[i] - cen[m])) for i in ids}
    by_y = sorted(main, key=lambda i: cen[i][0])
    order, k = [], 0
    for c in rows:
        order += sorted(by_y[k:k + c], key=lambda i: cen[i][1]); k += c
    out = []
    for m in order:
        f = a.copy()
        f[~np.isin(lab, [i for i in ids if owner[i] == m]), 3] = 0
        out.append(crop(f))
    return out

def anchor_x(f):  # 머리(상단 35%) 중심: 무기 길이에 흔들리지 않음
    xs = np.nonzero(f[:max(1, int(f.shape[0] * .35)), :, 3])[1]
    return float(np.median(xs))

def strip(name, fs, cell, body):
    """모든 프레임에 같은 배율, 발바닥을 셀 하단에 고정"""
    s = body / np.median([f.shape[0] for f in fs])
    half = max(max(anchor_x(f), f.shape[1] - anchor_x(f)) for f in fs)
    s = min(s, (cell / 2) / half, cell / max(f.shape[0] for f in fs))
    sheet = Image.new('RGBA', (cell * len(fs), cell))
    for i, f in enumerate(fs):
        im = Image.fromarray(f).resize((max(1, round(f.shape[1] * s)), max(1, round(f.shape[0] * s))), NEAR)
        sheet.paste(im, (i * cell + round(cell / 2 - anchor_x(f) * s), cell - im.height), im)
    sheet.save(f'{OUT}/{name}.png')

# 주인공
strip('hero_run', frames(load('1798288016787'), [3, 3]), 48, 40)
strip('hero_jump', frames(load('1798288019347'), [4]), 48, 38)
act = frames(load('1798288020489'), [3, 2])
strip('hero_dash', act[:3], 48, 38); strip('hero_hurt', act[3:], 48, 38)

# 장비 외형 16조합: 기본 외형에 장비 부위만 합성 (비트 1검 2갑 4수갑 8신)
look = {0: load('1798274019509'), 1: load('1798299420482'), 2: load('1798299353958'), 4: load('1798299358641'), 8: load('1798299359815')}
boxes = {1: [(1230, 700, 1900, 1520)], 4: [(520, 1130, 730, 1450), (1150, 1130, 1480, 1450)], 8: [(500, 1640, 1350, 1950)]}
idle = []
for mask in range(16):
    c = (look[2] if mask & 2 else look[0]).copy()
    for bit in (8, 4, 1):
        if mask & bit:
            for x0, y0, x1, y1 in boxes[bit]:
                c[y0:y1, x0:x1] = look[bit][y0:y1, x0:x1]
    idle.append(crop(c))
for mask, f in enumerate(idle):
    strip(f'hero_eq_{mask}', [f], 48, 42)

# 적·보스
strip('jiangshi', frames(load('1798288020736'), [4]), 48, 40)
strip('wraith', frames(load('1798291626166'), [4]), 48, 40)
strip('bandit', frames(load('1798291628472'), [4, 3]), 48, 40)
strip('taoist', frames(load('1798291629402'), [4, 3]), 48, 40)
strip('boss_siwang', frames(load('1798291632228'), [4, 4]), 64, 58)

def fit(name, a, w, h):
    im = Image.fromarray(crop(a)); s = min(w / im.width, h / im.height)
    im = im.resize((max(1, round(im.width * s)), max(1, round(im.height * s))), NEAR)
    c = Image.new('RGBA', (w, h)); c.paste(im, ((w - im.width) // 2, (h - im.height) // 2), im); c.save(f'{OUT}/{name}.png')

def part(a, x0, y0, x1, y1):
    h, w = a.shape[:2]
    return a[int(y0 * h):int(y1 * h), int(x0 * w):int(x1 * w)]

props = load('1798274037948')
fit('prop_box', part(props, 0, 0, .5, .5), 32, 32)
fit('item_gourd', part(props, 0, .5, .5, 1), 16, 16)
lab, n = nd.label(nd.binary_dilation(part(props, .5, .5, .95, .92)[..., 3] > 0, iterations=3))
q = part(props, .5, .5, .95, .92)
big = sorted(range(1, n + 1), key=lambda i: -(lab == i).sum())[:2]
big.sort(key=lambda i: nd.center_of_mass(lab == i)[1])
for name, i in zip(['item_silver', 'item_magnet'], big):
    f = q.copy(); f[lab != i, 3] = 0; fit(name, f, 16, 16)
fit('sword_flying', load('1798289092660'), 32, 16)
fit('palm_giant', load('1798289096681'), 96, 96)
two = load('1798289096868')
fit('proj_talisman', part(two, 0, 0, .5, 1), 24, 16)

# ── STEP 8-B ──
def path(n): return glob.glob(f'{SRC}/*/{n}.png')[0]
for name, num, rows, cell, body in [
    ('spearman', '1798308478008', [4, 3], 48, 40), ('blooddemon', '1798308478320', [4, 3], 48, 40),
    ('sorcerer', '1798308479811', [4, 3], 48, 40), ('boss_nokrim', '1798308631478', [4, 4], 64, 58),
    ('boss_blood', '1798308481554', [4, 4], 64, 58), ('npc_immortal', '1798308475848', [4], 48, 42)]:
    strip(name, frames(load(num), rows), cell, body)

def grid(num, items, soft=False):
    """items=[(이름, (x0,y0,x1,y1 비율), 너비, 높이)]. soft=반투명 광원 유지"""
    a = load(num)
    if soft:
        raw = np.array(Image.open(path(num)).convert('RGBA'))
        raw[int(raw.shape[0] * .9):, int(raw.shape[1] * .9):, 3] = 0
        a = raw
    for name, box, w, h in items:
        fit(name, part(a, *box), w, h)

def cells(cols, rows, names, w, h=None):
    return [(n, (i % cols / cols, i // cols / rows, (i % cols + 1) / cols, (i // cols + 1) / rows), w, h or w)
            for i, n in enumerate(names.split())]

grid('1798290045898', cells(3, 3, 'samjae meteor_sword thunder_palm flame_blade thunder_talisman poison_palm light_step iron_shirt breathing', 32))
grid('1798290048534', [(n, b, 32, 32) for n, b in [
    ('samjae_array', (0, 0, .333, .5)), ('meteor_flash', (.333, 0, .667, .5)), ('thunder_cloud_sword', (.667, 0, 1, .5)),
    ('vajra_palm', (0, .5, .5, 1)), ('flame_aura', (.5, .5, .9, 1))]])
grid('1798290047091', cells(2, 2, 'eq_weapon eq_armor eq_glove eq_boots', 32))
grid('1798309297023', cells(4, 2, 'ui_neigong ui_stone ui_box ui_lock ui_scroll ui_book ui_seal ui_oni', 32))
fit('item_stone', part(load('1798309297023'), .25, 0, .5, .5), 16, 16)
grid('1798309306416', [('aura_realm', (0, 0, .5, .5), 96, 96), ('aura_boss', (.5, 0, 1, .5), 96, 96),
    ('proj_blood', (.22, .5, .5, 1), 24, 16), ('frost', (.5, .5, 1, 1), 64, 64)], soft=True)
grid('1798291001932', [('prop_beacon', (0, 0, .5, .5), 32, 32), ('item_orb', (.5, 0, 1, .5), 16, 16),
    ('brazier', (0, .5, .5, 1), 48, 48), ('array_gate', (.5, .5, 1, 1), 64, 40)])
grid('1798309311351', cells(2, 2, 'deco_bamboo deco_rock deco_flag prop_dummy', 64))
fit('portrait_immortal', load('1798309548874'), 192, 192)
fit('portrait_hero', load('1798309549752'), 192, 192)
logo = Image.fromarray(crop(load('1798309545665')))
fit('logo', np.array(logo), 640, round(640 * logo.height / logo.width))

def background(num):
    im = Image.open(path(num)).convert('RGB')
    W, H = im.size  # 우하단 워터마크는 왼쪽 인접 영역으로 덮음
    im.paste(im.crop((int(W * .86), int(H * .86), int(W * .92), int(H * .98))), (int(W * .93), int(H * .86)))
    return im.resize((1920, 1080), Image.LANCZOS)

def save_bg(im, name): im.quantize(256).save(f'{OUT}/{name}.png', optimize=True)
save_bg(background('1798290992779'), 'bg_title')
save_bg(background('1798285587942'), 'bg_cave')
m = background('1798309303795')
for i in range(3): save_bg(m.crop((i * 640, 0, i * 640 + 640, 1080)), f'bg_map{i}')

for num, name in [('1798285589065', 'tile_canyon'), ('1798285592359', 'tile_blood')]:
    t = Image.open(path(num)).convert('RGB')
    t.paste(t.crop((1800, 1500, 2048, 1750)), (1800, 1800))
    t = t.resize((256, 256), NEAR)
    mm = Image.new('RGB', (512, 512))
    for x, y, im in [(0, 0, t), (256, 0, t.transpose(0)), (0, 256, t.transpose(1)), (256, 256, t.transpose(3))]:
        mm.paste(im, (x, y))
    mm.save(f'{OUT}/{name}.png')
