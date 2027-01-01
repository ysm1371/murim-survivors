/** 지형지물 밑동의 원형 충돌. 모든 좌표는 발밑 기준 */
export interface Obstacle { x: number; y: number; r: number; /** 점프·대시로 통과할 수 있는 지형 */ vault?: boolean }
const CELL = 128, key = (i: number, j: number) => (i + 4096) * 8192 + (j + 4096);
const NONE: readonly Obstacle[] = [];
/** 주인공 발밑 충돌 반경 */
export const HERO_R = 8;

export class Field {
  list: Obstacle[] = [];
  private grid = new Map<number, Obstacle[]>();
  /** 셀별 3×3 이웃 장애물. add·remove 때만 새 배열로 갱신 */
  private around = new Map<number, readonly Obstacle[]>();

  add(o: Obstacle) {
    this.list.push(o);
    const i = Math.floor(o.x / CELL), j = Math.floor(o.y / CELL), k = key(i, j);
    const cell = this.grid.get(k);
    if (cell) cell.push(o); else this.grid.set(k, [o]);
    this.refresh(i, j);
  }

  remove(o: Obstacle) {
    this.list = this.list.filter(v => v !== o);
    const i = Math.floor(o.x / CELL), j = Math.floor(o.y / CELL), k = key(i, j);
    this.grid.set(k, (this.grid.get(k) ?? []).filter(v => v !== o));
    this.refresh(i, j);
  }

  /** (ci, cj) 셀의 변경이 영향을 주는 3×3 캐시를 다시 만듦 */
  private refresh(ci: number, cj: number) {
    for (let i = ci - 1; i <= ci + 1; i++) for (let j = cj - 1; j <= cj + 1; j++) {
      const out: Obstacle[] = [];
      for (let a = i - 1; a <= i + 1; a++) for (let b = j - 1; b <= j + 1; b++) out.push(...this.grid.get(key(a, b)) ?? []);
      this.around.set(key(i, j), out);
    }
  }

  private near(x: number, y: number): readonly Obstacle[] {
    return this.around.get(key(Math.floor(x / CELL), Math.floor(y / CELL))) ?? NONE;
  }

  /**
   * 이미 (mx, my)만큼 이동한 위치를 장애물 밖으로 밀어냄. 법선 방향으로만 밀기 때문에 접선 방향 이동은 남아 미끄러짐.
   * max: 한 번에 밀 수 있는 거리(점프 착지 때 순간이동하지 않게 함)
   */
  slide(x: number, y: number, mx: number, my: number, cr: number, max = Infinity, leap = false) {
    const len = Math.hypot(mx, my);
    for (const o of this.near(x, y)) {
      if (leap && o.vault) continue;
      const R = o.r + cr, dx = x - o.x, dy = y - o.y, d = Math.hypot(dx, dy);
      if (d >= R) continue;
      const nx = d ? dx / d : 0, ny = d ? dy / d : 1, push = Math.min(R - d, max);
      x += nx * push; y += ny * push;
      // 정면으로 들이받으면 밀어내기만으로는 멈추므로 옆으로 흘려 줌
      if (len && (mx * nx + my * ny) / len < -0.92) {
        const side = nx * my - ny * mx >= 0 ? 1 : -1;
        x += -ny * side * len * 0.7; y += nx * side * len * 0.7;
      }
    }
    return { x, y };
  }

  inVault(x: number, y: number, cr: number) {
    return this.near(x, y).some(o => o.vault && Math.hypot(x - o.x, y - o.y) < o.r + cr);
  }

  /** 가장 가까운 '어느 장애물에도 겹치지 않는' 자리. 가까운 거리부터 원을 넓혀 가며 찾음 */
  freeSpot(x: number, y: number, cr: number, size: number) {
    for (let d = 2; d <= 200; d += 2) for (let i = 0; i < 32; i++) {
      const a = i * Math.PI / 16, px = x + Math.cos(a) * d, py = y + Math.sin(a) * d;
      if (px < 16 || px > size - 16 || py < 48 || py > size - 24) continue;
      if (this.near(px, py).every(o => Math.hypot(px - o.x, py - o.y) >= o.r + cr)) return { x: px, y: py };
    }
    return undefined;
  }

  /** 진행 방향(dir)이 막혀 있으면 접선 쪽으로 튼 각도를 돌려줌. mem.turn에 도는 쪽을 기억해 좌우로 떨지 않게 함 */
  steer(x: number, y: number, dir: number, cr: number, mem: { turn?: number }, leap = false) {
    const c = Math.cos(dir), s = Math.sin(dir);
    let hit: Obstacle | undefined, best = Infinity;
    for (const o of this.near(x, y)) {
      if (leap && o.vault) continue;
      const dx = o.x - x, dy = o.y - y, along = dx * c + dy * s, side = Math.abs(dy * c - dx * s), R = o.r + cr;
      if (along > 0 && along < R + 16 && side < R && along < best) { best = along; hit = o; }
    }
    if (!hit) { mem.turn = 0; return dir; }
    mem.turn ||= (hit.y - y) * c - (hit.x - x) * s > 0 ? -1 : 1;
    return Math.atan2(hit.y - y, hit.x - x) + mem.turn * 1.65;
  }
}
