// 가장 먼저 불러와야 다른 모듈의 로딩 중 에러도 잡힘
import './errorOverlay';
import Phaser from 'phaser';
import Boot from './scenes/Boot';
import Battle from './scenes/Battle';
import UI from './scenes/UI';
import Title from './scenes/Title';
import Cave from './scenes/Cave';
import Hub, { HubUI } from './scenes/Hub';
import WorldMap from './scenes/Map';
import Result from './scenes/Result';
import { fullscreenButton } from './systems/dom';
import { computeView } from './systems/screen';
import { lockedBox, lockScreen } from './systems/orient';
import { initAudio } from './systems/audio';
import { restoreBackup } from './systems/save';
import { initPwa } from './systems/pwa';
import { settingsButton } from './systems/settingsUI';
import { settings } from './systems/settings';
import { initDeviceProfile } from './systems/deviceProfile';

initDeviceProfile();
await restoreBackup();
void initPwa().catch(e => console.info('[pwa]', e));
const root = document.getElementById('game')!;
const size = () => computeView(...lockedBox(root.clientWidth || innerWidth, root.clientHeight || innerHeight));
const [width, height] = size();
// 「화면 흔들림」 OFF면 모든 씬의 카메라 흔들림을 건너뜀
const camera = Phaser.Cameras.Scene2D.Camera.prototype;
const shake = camera.shake;
camera.shake = function (this: Phaser.Cameras.Scene2D.Camera, ...args: Parameters<typeof shake>) {
  return settings.shake ? shake.apply(this, args) : this;
};
const game = new Phaser.Game({
  type: Phaser.AUTO, parent: root, width, height, pixelArt: true, antialias: false, roundPixels: true, backgroundColor: '#0f1114',
  scale: { mode: Phaser.Scale.FIT, autoCenter: Phaser.Scale.CENTER_BOTH },
  input: { activePointers: 3 },
  scene: [Boot, Title, Hub, HubUI, Cave, WorldMap, Battle, UI, Result],
});
(window as any).game = game;
fullscreenButton();
settingsButton(game);
initAudio(game);
const refit = () => {
  const [w, h] = size();
  game.scale.getParentBounds();
  if (game.scale.width !== w || game.scale.height !== h) game.scale.setGameSize(w, h);
  else game.scale.refresh();
};
new ResizeObserver(refit).observe(root);
window.addEventListener('murim-view', refit);
// 씬보다 먼저 등록해야 방향 변경 후의 크기로 다시 그림
window.addEventListener('murim-settings', refit);
document.addEventListener('fullscreenchange', lockScreen);

// 부팅 직후와 첫 터치에 방향 잠금 시도
lockScreen();
window.addEventListener('pointerdown', lockScreen, { once: true });
