# v1.4.0 Part 2: 빙궁 적 4종 + 보스 도트 시트. 사용: python3 tools/make-ice-mobs.py <원본 PNG 폴더>
# 규격은 make-sprites.py와 동일(가로 1줄, NEAREST, 전 프레임 같은 배율, 머리 중심 x정렬, 발바닥 셀 하단)
import sys, numpy as np
from PIL import Image
from scipy import ndimage as nd
SRC, OUT = sys.argv[1], 'public/assets/custom'

def load(num):
    a = np.array(Image.open(f'{SRC}/{num}.png').convert('RGBA'))
    # 별 워터마크는 반투명이라, 우하단 구석만 알파 기준을 높여 칼끝과 겹쳐도 지워지게 함
    y, x = int(a.shape[0] * .84), int(a.shape[1] * .88)
    a[y:, x:, 3] = np.where(a[y:, x:, 3] > 200, a[y:, x:, 3], 0)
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

def anchor_x(f):
    """머리 중심. 가는 창대·칼날은 열림 연산으로 지워 머리 위로 든 무기에 끌려가지 않게 함"""
    m = nd.binary_opening(f[..., 3] > 0, structure=np.ones((3, 3)), iterations=max(1, f.shape[0] // 40))
    m = m if m.any() else f[..., 3] > 0
    lab, _ = nd.label(m)
    m = lab == np.bincount(lab[lab > 0]).argmax()
    ys, xs = np.nonzero(m)
    return float(np.median(xs[ys < ys.min() + (ys.max() - ys.min()) * .35]))

def strip(name, fs, cell, body, quad=False):
    """quad(네발짐승)는 머리 대신 몸 전체 중심으로 정렬"""
    ax = [f.shape[1] / 2 if quad else anchor_x(f) for f in fs]
    s = body / np.median([f.shape[0] for f in fs[:4]])
    # 머리를 모든 프레임의 같은 열(cx)에 둠. 긴 창이 몸을 지나치게 줄이지 않도록 cx는 셀 중앙에서 cell/8까지 벗어날 수 있음
    left, right = max(ax), max(f.shape[1] - x for f, x in zip(fs, ax))
    s = min(s, cell / (left + right), (cell * 5 / 8) / max(left, right), cell / max(f.shape[0] for f in fs))
    cx = round(min(max(cell / 2, left * s), cell - right * s))
    sheet = Image.new('RGBA', (cell * len(fs), cell))
    for i, (f, x) in enumerate(zip(fs, ax)):
        im = Image.fromarray(f).resize((max(1, round(f.shape[1] * s)), max(1, round(f.shape[0] * s))), Image.NEAREST)
        sheet.paste(im, (i * cell + round(cx - x * s), cell - im.height), im)
    sheet.save(f'{OUT}/{name}.png', optimize=True)
    print(name, sheet.size, 'body', round(float(np.median([f.shape[0] for f in fs[:4]]) * s), 1))

strip('boss_ice', frames(load(1798510079429), [4, 4]), 64, 58)
strip('frost_wolf', frames(load(1798510080911), [4]), 48, 30, quad=True)
strip('ice_guard', frames(load(1798510083737), [4, 4]), 48, 40)
strip('ice_lancer', frames(load(1798510085740), [4, 4]), 48, 40)
strip('ice_sorcerer', frames(load(1798510085732), [4, 4]), 48, 40)
