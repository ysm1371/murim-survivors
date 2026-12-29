# GPT 참고용 에셋·도트 큰 틀 생성 가이드

> **역할:** GPT(이미지 생성)는 **분할하지 않은 참고용 시트(Concept & Sprite Reference Sheet)**를 뽑습니다.
> **이유:** AI 이미지 생성기는 정확한 픽셀 격자(48×48 등)나 완벽한 투명 배경을 한 번에 맞추기 어렵습니다. 따라서 GPT로 **화풍·색감·실루엣·동작의 큰 틀(통이미지)**을 먼저 확정하고, 이후 Aseprite나 자동 크롭 스크립트로 격자 분할 및 배경 제거를 진행합니다.

---

## 1. 모든 프롬프트에 공통으로 적용할 아트 규칙 (금지 사항)

- **화풍:** 16-bit 정통 중원 무협 픽셀 아트, 1px 어두운 먹선 외곽선, 바닥 그림자 없음, 단색 배경(추후 배경 제거용 순수 단색 `#FF00FF` 마젠타 또는 `#FFFFFF` 흰색).
- **필수 요소:** 상투(topknot), 삿갓(bamboo hat), 한푸 무복(hanfu martial arts robe), 양날 직검(Chinese Jian), 대도(Dao), 황색 도술 부적(yellow paper talisman).
- **절대 금지:** 일본 사무라이 투구·카타나·기모노, 서양 판타지 판금 갑옷·마법사 고깔모자·서양 룬.

---

## 2. GPT에 그대로 복사해서 쓰는 시트별 프롬프트 (총 7장)

### ① 주인공 동작 참고 시트 (`ref_hero_sheet.png`)
```text
Create an unsplit 16-bit pixel art sprite reference sheet for a traditional Chinese Wuxia swordsman protagonist, side view facing right.
Style: Crisp 16-bit retro pixel art, 1px dark ink outline, no ground shadow, flat solid magenta (#FF00FF) background for easy chroma-keying.
Character design: Young martial artist with black topknot hair, flowing white and slate-blue Chinese hanfu martial arts robe, red waist sash, holding a straight double-edged Chinese Jian sword. NO Japanese kimono, NO katana, NO Western armor.
Layout (organized in clear horizontal rows on one sheet):
- Row 1: Idle breathing animation (4 frames)
- Row 2: Running cycle animation (6 frames)
- Row 3: Qinggong leap/jump in mid-air (4 frames)
- Row 4: High-speed dash blur pose (3 frames)
- Row 5: Hurt recoil (2 frames) and defeat/collapse (4 frames)
Keep consistent character proportions and colors across all poses.
```

### ② 일반 적 4종 참고 시트 (`ref_enemies_sheet.png`)
```text
Create an unsplit 16-bit pixel art enemy sprite reference sheet for a traditional Chinese Wuxia game, side view facing right.
Style: Crisp 16-bit pixel art, 1px dark outline, no ground shadow, solid magenta (#FF00FF) background.
Layout (4 distinct horizontal rows, 4 frames of movement/action each):
- Row 1 (Jiangshi): Qing-dynasty hopping zombie in dark blue official robe with a yellow paper talisman stuck on its forehead, arms outstretched.
- Row 2 (Wraith): Floating pale cyan-green ghostly spirit in tattered ancient Chinese robes, translucent eerie vibe.
- Row 3 (Bandit): Murim mountain bandit wearing a wide bamboo hat (satgat), rough olive-brown martial vest, wielding a curved Chinese Dao blade.
- Row 4 (Evil Taoist): Sinister Taoist priest in dark purple-black robe with hair bun, holding a wooden sword and floating yellow talismans.
NO Western undead, NO Japanese yokai or samurai.
```

### ③ 지역 보스 3종 참고 시트 (`ref_bosses_sheet.png`)
```text
Create an unsplit 16-bit pixel art boss monster reference sheet for a Chinese Wuxia game, side view facing right. Each boss should look twice as large and intimidating as normal enemies.
Style: Crisp 16-bit pixel art, 1px dark outline, no ground shadow, solid magenta (#FF00FF) background.
Layout (3 distinct horizontal rows, showing Idle, Move, and Signature Attack poses for each):
- Row 1 (Bamboo Corpse King): Towering ancient armored Jiangshi warlord with tattered golden-jade royal robes, glowing eerie green aura, heavy claws.
- Row 2 (Green Forest Chieftain): Massive muscular bandit leader with tiger-fur shoulder cape, wide bamboo hat, wielding a giant heavy Chinese broadsword (Dao).
- Row 3 (Blood War Demon General): Demonic Murim general in obsidian-black and crimson-red martial robes, surrounded by dark blood-red qi energy, wielding a wicked crimson-edged blade.
Strict Chinese Wuxia aesthetic only.
```

### ④ NPC · 파괴 오브젝트 · 기믹 오브젝트 시트 (`ref_props_sheet.png`)
```text
Create an unsplit 16-bit pixel art game props and NPC reference sheet for a Chinese Wuxia action RPG.
Style: Crisp 16-bit pixel art, 1px dark outline, no ground shadow, solid magenta (#FF00FF) background.
Items arranged neatly in a grid:
1. Translucent ghostly old Wuxia Immortal NPC (white beard, flowing Taoist robe, floating gently, 2 poses).
2. Destructible clay wine jar (intact and broken).
3. Destructible wooden treasure crate (intact and broken).
4. Drops: Silver ingot (Sycee), red healing gourd bottle, glowing blue magnet talisman, purple enhancement stone.
5. Stage gimmicks: Ancient stone seal stele with glowing talisman, wooden bandit signal brazier with fire, glowing crimson blood-qi orb.
6. Hub props: Bronze dragon incense burner, Taiji/Bagua teleportation magic circle on the ground, wooden red lantern.
```

### ⑤ 배경 타일셋 4종 참고 시트 (`ref_tilesets_sheet.png`)
```text
Create an unsplit 16-bit pixel art top-down 2D tileset reference sheet for a Chinese Wuxia game.
Style: Crisp 16-bit retro pixel art, rich atmospheric colors, top-down 3/4 RPG perspective.
Divide the image into 4 clear square quadrants representing 4 different biomes (seamless ground tiles, path tiles, rocks, trees/pillars):
- Top-Left (Ghostly Bamboo Forest): Misty dark emerald ground, tall bamboo stalks, mossy stones, fallen bamboo leaves.
- Top-Right (Green Forest Canyon): Rugged ochre dirt cliffs, dry grass, wooden bandit barricades, pine trees.
- Bottom-Left (Bloody Battlefield): Scorched dark-red earth, broken Chinese swords stuck in the ground, tattered war banners, dark rocks.
- Bottom-Right (Nameless Cave Hub): Smooth dark grey cave stone floor, carved ancient stone walls, subtle moss.
```

### ⑥ 무공 아이콘 14종 & 장비 아이콘 4종 시트 (`ref_icons_sheet.png`)
```text
Create an unsplit 16-bit pixel art RPG skill and equipment icon sheet for a Chinese Wuxia game.
Style: Crisp 16-bit pixel art, bold readable silhouettes, dark ink border, organized in a clean square grid on a solid dark slate background.
Row 1 & 2 (9 Basic Martial Arts Icons):
1. Basic Sword Slash (blue-white), 2. Flying Homing Sword (cyan), 3. Thunder Palm Strike (gold), 4. Flame Blade (orange-red), 5. Lightning Talisman (yellow paper + bolt), 6. Poison Cloud Palm (toxic green), 7. Qinggong Footwork/Feather (wind cyan), 8. Iron Shirt Shield (bronze-gold), 9. Qi Breathing Lotus (soft jade).
Row 3 (5 Merged Ultimate Icons):
10. Ten-Thousand Sword Array, 11. Meteor Flash Cross-Slash, 12. Thunder Cloud Sword, 13. Giant Golden Buddha Palm, 14. Primordial Flame Aura.
Row 4 (4 Equipment Slot Icons):
15. Chinese Jian Sword, 16. Martial Robe Armor, 17. Bracers/Gloves, 18. Cloth Martial Boots.
```

### ⑦ 타이틀 화면 일러스트 참고본 (`ref_title_art.png`)
```text
Create a vertical (9:16 portrait) 16-bit pixel art title screen illustration for a mobile Chinese Wuxia roguelike game titled "무림생존록".
Scene: A lone Wuxia swordsman in a white and blue hanfu robe standing on a misty cliff edge inside a moonlit bamboo forest, holding a glowing Jian sword, looking out over a vast ancient Chinese mountain range with distant martial sects and drifting clouds.
Atmosphere: Epic, mysterious, classic 1990s pixel art aesthetic. Leave clean dark sky space in the upper third for the game logo. NO text in the image.
```

---

## 3. GPT 결과물 수령 후 후처리 파이프라인

1. **총괄(Gemini) 검수:** 생성된 통이미지에서 일본/서양 요소 혼입 여부, 캐릭터 비율 일관성 확인.
2. **배경 제거 및 분할:** Aseprite(또는 Python `Pillow` 크롭 스크립트)로 마젠타(`#FF00FF`) 배경을 투명화하고 `plan_v2.1.md` 9장 규격(`48×48`, `40×40`, `80×80`, `32×32`, `24×24`)에 맞춰 스프라이트 시트로 정렬.
3. **엔진 투입:** 완성된 PNG를 `public/assets/` 지정 경로에 덮어쓰기만 하면, 클로드가 만들어 둔 `assetManifest.ts`가 자동으로 임시 도형을 실제 도트로 교체합니다.