import { GAME_VERSION } from './version';
import { isApp, toggleFullscreen } from './dom';
import type Phaser from 'phaser';
import type Battle from '../scenes/Battle';
import { copySave, downloadSave, pickSaveFile, saveDialog } from './dom';
import { applyLatest, canInstall, install, offlineReady } from './pwa';
import { blockThrough, closeModal } from './modal';
import { lockScreen } from './orient';
import { resetSave } from './save';
import { setSetting, settings } from './settings';

/** 전투를 멈추고, 되돌리는 함수를 돌려줌 (이미 멈춰 있으면 그대로 둠) */
export function holdBattle(game: Phaser.Game) {
  if (!game.scene.isActive('battle')) return () => {};
  const s = game.scene.getScene('battle') as Battle;
  if (s.paused || s.over) return () => {};
  s.setPaused(true);
  return () => { if (s.sys.isActive() && s.pending <= 0) s.setPaused(false); };
}

/** 우측 상단 톱니바퀴 + HTML 설정창 (고해상도·슬라이더 입력) */
export function settingsButton(game: Phaser.Game) {
  const gear = document.createElement('button');
  gear.id = 'gear'; gear.setAttribute('aria-label', '설정');
  if (!document.getElementById('fs')) gear.classList.add('solo');
  gear.onclick = () => open(game);
  blockThrough(gear);
  document.body.appendChild(gear);
}

function open(game: Phaser.Game) {
  if (document.getElementById('settings')) return;
  const resume = holdBattle(game);
  const box = document.createElement('div');
  box.id = 'settings';
  blockThrough(box);
  const range = (k: 'zoom' | 'btnAlpha' | 'bgm' | 'sfx', label: string, min: number, max: number, step: number) =>
    `<label>${label}<input type="range" data-k="${k}" min="${min}" max="${max}" step="${step}" value="${settings[k]}"><output></output></label>`;
  box.innerHTML = `<div><h2>설정 <small>v${GAME_VERSION}</small></h2><section>
    <label>화면 모드<span data-screen><button data-v="auto">자동</button><button data-v="phone">휴대폰</button><button data-v="tablet">태블릿</button></span></label>
    <label>화면 방향<span data-orient><button data-v="landscape">가로 고정</button><button data-v="portrait">세로 고정</button><button data-v="auto">자동 회전</button></span></label>
    ${range('zoom', '카메라 줌', 0.8, 1.5, 0.05)}
    <label>UI 크기<span data-ui><button data-v="0.85">작게</button><button data-v="1">보통</button><button data-v="1.15">크게</button></span></label>
    ${range('btnAlpha', '버튼 투명도', 0.3, 1, 0.05)}
    ${range('bgm', '배경음악 볼륨', 0, 1, 0.05)}
    ${range('sfx', '효과음 볼륨', 0, 1, 0.05)}
    <label>전체 음소거<input type="checkbox" data-mute></label>
    <label>미니맵 표시<input type="checkbox" data-mini></label>
    <label>화면 흔들림<input type="checkbox" data-shake></label>
    ${isApp ? '<label>앱 자동 전체화면<input type="checkbox" data-auto></label><nav><button data-full>전체화면 전환</button></nav>' : ''}
    <h2>앱 / 업데이트 / 저장 관리</h2><small>v${GAME_VERSION} · ${offlineReady() ? '오프라인 준비 완료' : '오프라인 준비 전'}</small>
    <nav><button data-p="update">최신 버전 적용 (캐시 초기화)</button></nav>${canInstall() && !isApp && /Android/i.test(navigator.userAgent) ? '<nav><button data-p="install">앱 설치하기</button></nav>' : ''}
    <h2>세이브 백업 / 기기 이동</h2>
    <nav><button data-a="export">세이브 코드 복사</button><button data-a="import">세이브 코드 불러오기</button></nav>
    <nav><button data-a="download">파일 백업(.json)</button><button data-a="upload">파일 복원</button></nav>
    <nav><button data-a="reset">데이터 초기화</button></nav>
    <nav data-settle><button data-a="settle" style="background:#8a2a22;color:#fff">전투 종료 · 정산하기</button></nav>
    <nav><button data-a="title">타이틀로 나가기(게임 종료)</button></nav></section>
    <footer><small>v${GAME_VERSION}</small><nav><button data-a="close">닫기</button></nav></footer></div>`;
  const all = <T extends Element>(q: string) => Array.from(box.querySelectorAll<T>(q));
  const sync = () => {
    for (const i of all<HTMLInputElement>('input[data-k]')) {
      const k = i.dataset.k as 'zoom';
      i.nextElementSibling!.textContent = k === 'zoom' ? `${settings[k].toFixed(2)}x` : `${Math.round(settings[k] * 100)}%`;
    }
    for (const b of all<HTMLButtonElement>('[data-ui] button')) b.classList.toggle('on', +b.dataset.v! === settings.uiScale);
    for (const b of all<HTMLButtonElement>('[data-orient] button')) b.classList.toggle('on', b.dataset.v === settings.orient);
    for (const b of all<HTMLButtonElement>('[data-screen] button')) b.classList.toggle('on', b.dataset.v === settings.screenMode);
    box.querySelector<HTMLInputElement>('[data-mute]')!.checked = settings.muted;
    box.querySelector<HTMLInputElement>('[data-mini]')!.checked = settings.minimap;
    box.querySelector<HTMLInputElement>('[data-shake]')!.checked = settings.shake;
  };
  for (const i of all<HTMLInputElement>('input[data-k]')) i.oninput = () => { setSetting(i.dataset.k as 'zoom', +i.value); sync(); };
  for (const b of all<HTMLButtonElement>('[data-ui] button')) b.onclick = e => { e.preventDefault(); setSetting('uiScale', +b.dataset.v!); sync(); };
  box.querySelector<HTMLInputElement>('[data-mute]')!.onchange = e => setSetting('muted', (e.target as HTMLInputElement).checked);
  box.querySelector<HTMLInputElement>('[data-mini]')!.onchange = e => setSetting('minimap', (e.target as HTMLInputElement).checked);
  box.querySelector<HTMLInputElement>('[data-shake]')!.onchange = e => {
    const on = (e.target as HTMLInputElement).checked;
    setSetting('shake', on);
    // 끄는 즉시 진행 중인 흔들림도 정지 (일시정지된 씬 포함)
    if (!on) for (const sc of game.scene.getScenes(false)) sc.cameras?.main?.shakeEffect?.reset();
  };
  for (const b of all<HTMLButtonElement>('[data-orient] button')) b.onclick = e => { e.preventDefault(); setSetting('orient', b.dataset.v as 'auto'); lockScreen(); sync(); };
  for (const b of all<HTMLButtonElement>('[data-screen] button')) b.onclick = e => { e.preventDefault(); setSetting('screenMode', b.dataset.v as 'auto'); sync(); };
  let armed = false, leaving = false;
  const quit = box.querySelector<HTMLButtonElement>('[data-a="title"]')!;
  if (game.scene.isActive('title')) quit.parentElement!.remove();
  const battleNow = game.scene.getScene('battle') as unknown as { training: boolean; over: string; end(r: 'dead'): void };
  if (!(game.scene.isActive('battle') || game.scene.isPaused('battle')) || battleNow.training || battleNow.over) box.querySelector('[data-settle]')!.remove();
  let settling = false;
  for (const b of all<HTMLButtonElement>('[data-a]')) b.onclick = () => {
    const a = b.dataset.a;
    if (a === 'close') { closeModal(box); resume(); return; }
    if (a === 'settle') {
      if (!settling) { settling = true; b.textContent = '현재까지의 기록을 정산하고 종료할까요? (한 번 더)'; return; }
      closeModal(box); resume(); battleNow.end('dead'); return;
    }
    if (a === 'title') {
      // 전투 중에는 진행이 사라지므로 한 번 더 확인
      const battle = game.scene.isActive('battle') || game.scene.isPaused('battle');
      if (battle && !leaving) { leaving = true; b.textContent = '한 번 더: 이번 전투를 버리고 나감'; return; }
      closeModal(box);
      for (const sc of game.scene.getScenes(false)) if (sc.sys.isActive() || sc.sys.isPaused()) game.scene.stop(sc.sys.settings.key);
      game.anims.resumeAll(); game.scene.start('title'); return;
    }
    if (a === 'export') { void copySave().then(ok => { if (ok) b.textContent = '복사했습니다'; }); return; }
    if (a === 'import') return saveDialog(a, () => location.reload());
    if (a === 'download') return downloadSave();
    if (a === 'upload') return pickSaveFile();
    if (!armed) { armed = true; b.textContent = '한 번 더: 모두 삭제'; return; }
    void resetSave().then(() => location.reload());
  };
  for (const b of all<HTMLButtonElement>('[data-p]')) b.onclick = async () => {
    if (b.dataset.p === 'install') { await install(); b.remove(); return; }
    // 전투 중에는 새로고침으로 진행이 사라지므로 한 번 더 확인
    if ((game.scene.isActive('battle') || game.scene.isPaused('battle')) && !b.dataset.armed) { b.dataset.armed = '1'; b.textContent = '한 번 더: 전투를 버리고 적용'; return; }
    b.disabled = true; b.textContent = '적용 중…';
    const fail = await applyLatest();
    if (fail) { b.textContent = fail; b.disabled = false; }
  };
  const auto = box.querySelector<HTMLInputElement>('[data-auto]');
  if (auto) {
    auto.checked = settings.autoFull; auto.onchange = () => setSetting('autoFull', auto.checked);
    box.querySelector<HTMLButtonElement>('[data-full]')!.onclick = () => toggleFullscreen();
  }
  sync();
  document.body.appendChild(box);
}

/** 세로 화면 안내 (무시하고 진행 가능) */
export function rotateNotice(game: Phaser.Game) {
  let skipped = false, resume: (() => void) | undefined;
  const box = document.createElement('div');
  box.id = 'rotate';
  blockThrough(box);
  box.innerHTML = '<p>가로 화면으로 돌려주세요</p><button>이대로 진행</button>';
  const update = () => {
    const show = !skipped && innerHeight > innerWidth;
    if (show === box.isConnected) return;
    if (show) { resume = holdBattle(game); document.body.appendChild(box); }
    else { closeModal(box); resume?.(); }
  };
  box.querySelector('button')!.onclick = () => { skipped = true; update(); };
  addEventListener('resize', update);
  update();
}
