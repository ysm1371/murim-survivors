import type Phaser from 'phaser';

/** 텍스처가 있고 프레임이 1장 이상인 애니메이션만 재생 가능. anims.exists()만으로는 빈 애니메이션을 못 거름 */
export function canPlay(s: Phaser.Scene, key: string) {
  const frames = s.anims.get(key)?.frames;
  return !!frames?.length && s.textures.exists(frames[0].textureKey);
}

export function safePlay(o: Phaser.GameObjects.Sprite, key: string, ignoreIfPlaying = false, startFrame = 0) {
  if (!canPlay(o.scene, key)) return false;
  // 구간이 잘린 애니메이션에서 startFrame이 범위를 넘지 않게 함
  o.play({ key, startFrame: startFrame % o.scene.anims.get(key)!.frames.length }, ignoreIfPlaying);
  return true;
}
