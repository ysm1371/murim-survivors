# 무림생존록 (기반 코드 전용)
- 혼자 즐기는 모바일 세로 웹게임(짧은 변 360 반응형, Phaser 4.3.0 + TypeScript + Vite).
- 한 번에 한 STEP만 진행. 범위 밖 기능은 만들지 말고 제안만 기록.
- 모든 수치·무공·적·웨이브·지역은 `src/data/*.json`에 데이터 드리븐으로 분리.
- 일반 몬스터 체력 상한은 4지역(`hpMult: 3.6`, 기본 HP `40~68`)을 기준으로 고정하며, 5지역 이후 신규 지역도 체력 인플레이션 대신 몹 조합·패턴으로 난이도를 구성한다.
- **에셋 규칙:** 도트를 직접 생성하지 않는다. `src/config/assetManifest.ts`에 키와 프레임 크기를 정의하고, 실제 PNG가 없으면 자동으로 지정 색상의 임시 도형(Placeholder) 텍스처를 생성해 렌더링한다.
- `pixelfx`는 `--no-actor`, 15~20fps로 추출하며 `status/*`는 절대 사용하지 않는다.
- **오프라인 통합 VFX 팩 `murim-vfx-pack-clean.zip`** (저장소에 복사하지 않는다. 카탈로그: 팩 루트 `MURIM-VFX-CATALOG.md`)
  - `pixelfx`(무협 엄선 253종): `node pixelfx/tools/render.mjs <id> --sheet --bg none --no-actor --fps 15~20` (`--fps`에는 15~20 중 한 값을 넣는다)
  - `jeff-fx`: `node jeff-fx/tools/render.mjs <id> --out <dir>` (`taiji_formation`, `double_dragon`, `flying_dragon` 등). 원점은 `meta.jeff_fx.pivot_normalized` 참고. 2048px 초과 시 Python PIL로 여백 트림·가로 스트립 재배치 후 `public/assets/custom/`에 저장.

## 문서 위계
1. `docs/master.md` (v3.1) — **최우선** 실행 기준서
2. `docs/lore.md` — 세계관·24문파 참고
3. `docs/progress.md` — 작업 이력

## 작업 흐름 (오프라인 `patch.zip`)
- 첨부된 `code-pack.zip`에서 작업하고 결과는 `patch.zip`으로 납품한다. 커밋·빌드·배포는 CI(`apply-patch.yml`)가 한다.
- 납품 시 `docs/progress.md`를 갱신하고, 폰에서 확인할 체크리스트를 출력한다.

## 공식 `patch.zip` 납품 규격

### ZIP 구성
- 루트에 `patch-manifest.json` + 변경·추가한 `game/...` 파일만 담는다.
- 금지: 폴더 엔트리, 심볼릭 링크, 중복 항목, 경로의 `..`·`\`, `.github/`, `game/node_modules/`, `game/dist/`, `game/.fx-tmp/`, `game/tools/asset-index.json`.
- `game/tools/areas.json`은 삭제할 수 없다.

### `patch-manifest.json` (모든 필드 필수)

| 필드 | 규칙 |
|---|---|
| `patchId` | `^[A-Za-z0-9][A-Za-z0-9_-]{1,62}[A-Za-z0-9]$` — 기존 커밋의 `[patchId]`와 중복 불가 |
| `version` | `^[0-9]+\.[0-9]+\.[0-9]+(-[A-Za-z0-9]+)?$` |
| `area` | `combat` · `stages` · `meta-ui` · `assets` · `core` · `docs` · `infra` 중 1개 |
| `baseCommit` | `BUILD_INFO.txt`의 `sha` 40자리 그대로 (`^[0-9a-f]{40}$`) |
| `files` | `[{ "path": "game/...", "sha256": "<64자리 소문자 hex>" }]` — ZIP의 `game/` 파일과 1:1 일치 |
| `delete` | 삭제할 실제 추적 파일 경로 배열. 와일드카드 금지, `files`와 겹치면 안 됨. 없으면 `[]` |
| `crossAreaFiles` | `[{ "path": "game/...", "reason": "사유" }]` — `common` ∪ `area` 밖 파일을 불가피하게 건드릴 때만. 없으면 `[]` |

```json
{
  "patchId": "example-01",
  "version": "1.4.3",
  "area": "docs",
  "baseCommit": "<BUILD_INFO.txt의 sha>",
  "files": [{ "path": "game/docs/progress.md", "sha256": "<sha256>" }],
  "delete": [],
  "crossAreaFiles": []
}
```

## 영역 잠금 & 오프라인 검증
- **1턴 1주영역.** 영역별 파일은 `game/tools/areas.json`이 기준이다. `common`(`docs/progress.md`, `package.json`)은 모든 영역에서 수정할 수 있다.
- 오프라인 환경에서는 `npm ci`·`tsc`·`vite build`를 실행하지 않는다(CI가 자동 수행). 실행하지 않은 사실을 보고한다.
- 납품 전 필수:
  1. `game/`에서 `node tools/check-assets.mjs --use-index --manifest <patch-manifest.json>` 통과
  2. JSON 파싱 · 수정 파일 구문 확인
  3. manifest의 `sha256`·파일 목록과 ZIP 내용 대조
- 런타임 오류 복구에 `git reset` 롤백을 쓰지 않는다. `code-pack-prev.zip` 기반의 **정방향 복구 `patch.zip`**으로만 처리한다.

## 영구 렌더링 규칙 (모든 STEP에 적용, 공용 값은 `src/systems/ground.ts`)
- **규칙 A (발밑 좌표):** 캐릭터·적·오브젝트는 발밑 좌표 `footY`를 기준선으로 삼는다. 지면·낙하형 스킬(낙뢰, 불기둥, 장판, 충격파, 장인)은 몸통 중앙이 아닌 `footY`에 놓는다. 낙하형 스프라이트는 `setOrigin(0.5, 0.96)`. 시트의 착지선이 0.96이 아니면 원점을 바꾸지 말고 시트를 잘라 맞춘다(`tools/make-sprites-13.py`). 지면 판정도 발밑끼리 비교한다.
- **규칙 B (바닥 이펙트):** 바닥 장판·오라·지면 충격파·보스 예고는 `DEPTH_GROUND_FX`(모든 캐릭터·적·그림자 아래), `rotation = 0`(회전이 필요하면 납작한 컨테이너 안의 자식만 회전), `scaleY = scaleX * 0.65~0.72`. `flat()`을 쓰고, 크기 트윈은 `scale` 대신 `scaleX`·`scaleY`를 따로 준다.
- **규칙 C (구코드 삭제):** 이펙트·투사체를 바꿀 때는 옛 코드·회전·스프라이트·시트·매니페스트 항목·생성 스크립트를 프로젝트 전체에서 검색해 모두 지운다.
- 바닥에 놓인 오브젝트는 `setOrigin(0.5, 1)` + `grounded` 데이터, 상하 부유 애니메이션 금지, 접촉 그림자는 바닥선에 밀착(alpha 0.45).
- **규칙 D (지형지물 그림자 원칙):** 지면/자갈 베이스가 그려진 프롭(3지역)에는 타원 그림자를 붙이지 않는다. 2지역 입체 구조물은 `alpha 0.22~0.28`. 5·6지역 `SOLID` 프롭·`vault` 장애물은 `alpha 0.34~0.42`의 납작한 접지 타원(세로=가로의 22~28%)을 스프라이트 바로 아래에 밀착하고, `FLAT` 문양에는 넣지 않는다.
- **도트·도형 역할 분리:** 꽃·무기·지면 균열·공격 반원 같은 형태/타격 몸체는 `Graphics`로 그리지 말고 전용 도트 스프라이트(`pixelfx`·커스텀 시트)를 쓴다. `Graphics`는 얇은 예고 장판·보조 링·접지 그림자에만 쓴다.
- **눈뽕(`ADD`) 금지:** 밝은 스프라이트 3겹 이상 `BlendModes.ADD` 중첩과 과한 전체 화면 흰 플래시 금지. 색 변경은 `ADD` 덧칠보다 팔레트 리매핑 우선.
- **전용 에셋 부재 시 돌려막기 금지:** 어울리지 않는 시트(불꽃 링·태극·번개 등)를 억지로 확대·합성하지 말고 필요한 에셋을 명시해 요청한다.
