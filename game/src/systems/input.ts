import { isAnyModalOpen } from './modal';
import Phaser from 'phaser';
import type Battle from '../scenes/Battle';

/** 설계 좌표(px). 되돌림: 진행 방향에서 이만큼 물러나면 중심을 옮겨 즉시 반전 */
const RADIUS = 28, DEAD = 7, TURN_BACK = 9;

/** UI 씬에서 조이스틱·키보드·수동 조준 입력을 받아 battle.controls에 씀 */
export function createInput(ui: Phaser.Scene, s: Battle, blocked: () => boolean) {
  let stick = -1, aimId = -1, typing = false;
  const tip = new Phaser.Math.Vector2();
  const ring = ui.add.circle(0, 0, RADIUS, 0x0b0c0f, 0.3).setStrokeStyle(1.5, 0xc9a45c, 0.7).setVisible(false);
  const knob = ui.add.circle(0, 0, 17, 0xeee8da, 0.45).setVisible(false);
  const release = () => { stick = aimId = -1; s.controls.aiming = false; s.controls.move.set(0, 0); ring.setVisible(false); knob.setVisible(false); };
  const aimAt = (p: Phaser.Input.Pointer) => {
    if (!s.cameras?.main || !s.hero?.active) return;
    const w = s.cameras.main.getWorldPoint(p.x, p.y);
    s.controls.aim.set(w.x - s.hero.x, w.y - s.hero.y).normalize();
  };
  // 캔버스 좌표 → UI 설계 좌표
  const px = (p: Phaser.Input.Pointer) => p.x / ui.cameras.main.zoom + ui.cameras.main.scrollX;
  const py = (p: Phaser.Input.Pointer) => p.y / ui.cameras.main.zoom + ui.cameras.main.scrollY;
  ui.input.on('pointerdown', (p: Phaser.Input.Pointer, over: unknown[]) => {
    if (blocked() || isAnyModalOpen() || over.length) return;
    // 세로 한손 모드(자동 조준)는 화면 어디를 끌어도 이동
    const left = p.x < ui.scale.width / 2 || (ui.scale.height > ui.scale.width && !s.controls.manual);
    if (left && stick < 0) {
      stick = p.id;
      ring.setPosition(px(p), py(p)).setVisible(true); knob.setPosition(px(p), py(p)).setVisible(true);
      tip.set(px(p), py(p));
    } else if (!left && s.controls.manual) { aimId = p.id; s.controls.aiming = true; aimAt(p); }
  });
  ui.input.on('pointermove', (p: Phaser.Input.Pointer) => {
    if (isAnyModalOpen()) return;
    if (p.id === aimId) aimAt(p);
    if (p.id !== stick) return;
    const x = px(p), y = py(p), dir = s.controls.move;
    // 손가락이 진행 방향의 끝점(tip)에서 되돌아오면 중심을 끝점으로 당겨 옴
    const along = (x - tip.x) * dir.x + (y - tip.y) * dir.y;
    if (along < -TURN_BACK) { ring.setPosition(tip.x, tip.y); tip.set(x, y); }
    else if (along >= 0) tip.set(x, y);
    const d = new Phaser.Math.Vector2(x - ring.x, y - ring.y);
    // 반경을 넘으면 중심이 손가락을 따라옴
    if (d.length() > RADIUS) { const o = d.clone().setLength(d.length() - RADIUS); ring.x += o.x; ring.y += o.y; d.setLength(RADIUS); }
    knob.setPosition(ring.x + d.x, ring.y + d.y);
    // 데드존 밖이면 항상 최고 속도
    if (d.length() <= DEAD) d.set(0, 0); else d.normalize();
    dir.set(d.x, d.y);
  });
  const up = (p: Phaser.Input.Pointer) => { if (p.id === stick) release(); if (p.id === aimId) { aimId = -1; s.controls.aiming = false; } };
  ui.input.on('pointerup', up).on('pointerupoutside', up);

  const K = ui.input.keyboard?.addKeys('W,A,S,D,UP,LEFT,DOWN,RIGHT,SPACE,SHIFT', false) as Record<string, Phaser.Input.Keyboard.Key> | undefined;
  const poll = () => {
    // 모달이 뜨면 누르고 있던 조이스틱을 놓음
    if (isAnyModalOpen()) { if (stick >= 0 || aimId >= 0 || typing) { typing = false; release(); } return; }
    if (!K || blocked()) return;
    const down = (a: string, b: string) => +(K[a].isDown || K[b].isDown);
    const x = down('D', 'RIGHT') - down('A', 'LEFT'), y = down('S', 'DOWN') - down('W', 'UP');
    if (x || y) { typing = true; s.controls.move.set(x, y).normalize(); }
    else if (typing) { typing = false; if (stick < 0) s.controls.move.set(0, 0); }
    if (Phaser.Input.Keyboard.JustDown(K.SPACE)) s.jump();
    if (Phaser.Input.Keyboard.JustDown(K.SHIFT)) s.dash();
  };
  return { release, poll };
}
