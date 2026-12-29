import { mode } from './levels';
import { blockThrough, closeModal } from './modal';
import { bossOf } from './boss';

/** 10분 보스 격파 선택 창. 닫는 함수를 돌려줌 */
export function bossChoice(stage: string, onReturn: () => void, onContinue: () => void) {
  const box = document.createElement('div');
  box.id = 'bosswin';
  blockThrough(box);
  box.innerHTML = `<div><h2>보스 격파</h2><p></p><small>클리어 기록과 다음 지역 해금을 저장했습니다.</small>
    <button data-a="stay">${mode.sura ? '무한 수라' : '무한 생존'} 계속하기<span>적이 매 분 강해지고, ${mode.sura ? 3 : 5}분마다 강화 보스가 옵니다</span></button>
    <button data-a="home">동굴로 돌아가기<span>지금까지 얻은 보상을 정산합니다</span></button></div>`;
  box.querySelector('p')!.textContent = `${bossOf(stage).name} 처치`;
  const buttons = Array.from(box.querySelectorAll('button'));
  // 조작 중이던 손가락이 바로 눌러 버리지 않게 잠깐 잠금
  buttons.forEach(b => { b.disabled = true; b.onclick = () => { closeModal(box); (b.dataset.a === 'stay' ? onContinue : onReturn)(); }; });
  setTimeout(() => buttons.forEach(b => { b.disabled = false; }), 600);
  document.body.appendChild(box);
  return () => closeModal(box);
}
