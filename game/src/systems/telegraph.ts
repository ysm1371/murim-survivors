// 바닥 예고 도형: 타입과 그리기 (수명 감소는 boss.ts의 updateBoss)
import Phaser from 'phaser';
import { GROUND_SQUASH } from './ground';

/** 붉은 예고. kind: 원 / 부채꼴(r, ang, arc) / 직선(r=길이, ang, width) */
export interface Mark { x: number; y: number; r: number; t: number; max: number; kind: 'circle' | 'fan' | 'line' | 'donut'; ang: number; arc: number; width: number; spokes?: number; inner?: number; /** 청백 테두리 + 납작한 바닥 투영 */ ice?: boolean; /** 잡몹 장판 (보스가 죽어도 유지) */ mob?: boolean; /** 납작한 원형 예고 (판정도 타원) */ flat?: boolean; /** 보스 패턴 예고 */ own?: boolean }
/** floor는 매 프레임 호출부에서 clear()한 뒤 넘김. time은 파동 애니메이션 기준 */
export function drawMarks(floor: Phaser.GameObjects.Graphics, marks: Mark[], time: number) {
  for (const m of marks) {
    const alpha = 0.15 + 0.25 * (1 - m.t / m.max), c = Math.cos(m.ang), sn = Math.sin(m.ang);
    floor.lineStyle(2, m.ice ? 0x9fe8ff : 0xff3333, 0.9).fillStyle(0xff2222, alpha);
    if (m.kind === 'donut') {
      // 납작한 고리: 안쪽(안전지대)은 비움
      const at = (i: number, r: number) => new Phaser.Math.Vector2(m.x + Math.cos(i * Math.PI / 24) * r, m.y + Math.sin(i * Math.PI / 24) * r * GROUND_SQUASH);
      for (let i = 0; i < 48; i++) floor.fillPoints([at(i, m.inner!), at(i, m.r), at(i + 1, m.r), at(i + 1, m.inner!)], true);
      floor.strokeEllipse(m.x, m.y, m.r * 2, m.r * 2 * GROUND_SQUASH).strokeEllipse(m.x, m.y, m.inner! * 2, m.inner! * 2 * GROUND_SQUASH);
    } else if ((m.ice || m.flat) && m.kind === 'circle') {
      floor.fillEllipse(m.x, m.y, m.r * 2, m.r * 2 * GROUND_SQUASH).strokeEllipse(m.x, m.y, m.r * 2, m.r * 2 * GROUND_SQUASH);
    } else if (m.kind === 'fan' && m.mob) {
      // 잡몹·정예 베기 예고: 48분할 원호, 옅은 단색 + 얇은 외곽선
      const pts = [new Phaser.Math.Vector2(m.x, m.y)];
      for (let i = 0; i <= 48; i++) { const a = m.ang - m.arc / 2 + m.arc * i / 48; pts.push(new Phaser.Math.Vector2(m.x + Math.cos(a) * m.r, m.y + Math.sin(a) * m.r)); }
      floor.fillStyle(0xff2222, 0.06 + 0.1 * (1 - m.t / m.max)).fillPoints(pts, true).lineStyle(1.2, 0xff4444, 0.45).strokePoints(pts, true);
    } else if (m.kind === 'fan') {
      floor.beginPath(); floor.moveTo(m.x, m.y); floor.arc(m.x, m.y, m.r, m.ang - m.arc / 2, m.ang + m.arc / 2); floor.closePath(); floor.fillPath(); floor.strokePath();
    } else if (m.kind === 'line') {
      const nx = -sn * m.width / 2, ny = c * m.width / 2, ex = m.x + c * m.r, ey = m.y + sn * m.r;
      floor.beginPath(); floor.moveTo(m.x + nx, m.y + ny); floor.lineTo(ex + nx, ey + ny); floor.lineTo(ex - nx, ey - ny); floor.lineTo(m.x - nx, m.y - ny); floor.closePath(); floor.fillPath(); floor.strokePath();
    } else {
      floor.strokeCircle(m.x, m.y, m.r).fillCircle(m.x, m.y, m.r);
      if (m.spokes) {
        // 퍼지는 파동 고리와 점선 외곽
        const p = (time * 1.6) % 1;
        floor.lineStyle(2, 0xff5555, 1 - p).strokeCircle(m.x, m.y, m.r * (1 + p * 2));
        for (let i = 0; i < 32; i += 2) { floor.beginPath(); floor.arc(m.x, m.y, m.r * 3, i * Math.PI / 16, (i + 1) * Math.PI / 16); floor.strokePath(); }
        floor.fillStyle(0xff2222, 0.08).fillCircle(m.x, m.y, m.r * 3);
      }
    }
  }
}
