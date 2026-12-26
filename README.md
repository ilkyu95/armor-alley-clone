# Armor Alley Clone

Armor Alley(1990)를 모델로 한 웹 기반 횡스크롤 전략 액션 게임.
헬리콥터를 조종하고 지상 유닛을 구매해서, **아군 밴(Van)을 적 기지까지 호송하면 승리**합니다.

Vanilla TypeScript + Canvas 2D — 게임 엔진/런타임 의존성 없음.

## 실행

```bash
npm install
npm run dev      # http://localhost:5173
```

배포용 빌드는 파일 하나로 나옵니다. `dist/index.html`을 더블클릭하거나 아무 정적 호스팅에 올리면 됩니다:

```bash
npm run build    # → dist/index.html (self-contained)
```

## 조작 (Armor Alley 웹 리메이크와 동일)

| 입력 | 동작 |
|---|---|
| 마우스 이동 | 헬리콥터가 포인터를 따라 비행 |
| Shift 또는 좌클릭 | 기관총 |
| Z 또는 Ctrl | 폭탄 |
| X | 유도 미사일 (자동 락온) |
| Space | 보병 공수 (낙하산) |
| T / M / V / I / E | 탱크 / 미사일 런처 / 밴 / 보병 / 엔지니어 주문 |
| F | 자동 방향전환 토글 |
| P | 일시정지, R | 게임 종료 후 재시작 |
| G | 그래픽 전환: CLASSIC(도형) ↔ ENHANCED(스프라이트) |

- 착륙장(`H` 패드)에 착지하면 연료/탄약/병력이 재보급되고 수리됩니다.
- 보병은 벙커를 점령하고, 엔지니어는 무력화된 포탑을 수리해 아군 포탑으로 만듭니다.
- 풍선(방공기구)에 닿으면 헬기가 손상됩니다. 쏘면 터지지만 시간이 지나면 재생성됩니다.
- 적 CPU도 헬리콥터와 유닛을 동일한 규칙으로 운용합니다. 난이도는 시작 화면에서 1/2/3.

## 개발

```bash
npm test                 # 단위 테스트 (vitest)
npm run typecheck        # tsc --noEmit
node scripts/smoke.mjs   # 헤드리스 브라우저 스모크 테스트 (dev 서버 + Edge 필요)
node scripts/check-dist.mjs  # 빌드 산출물 file:// 동작 확인
```

## 그래픽 모드

두 가지 그래픽을 모두 쓸 수 있습니다. 시작 화면이나 게임 중에 `G`로 전환하며, 선택은 브라우저에 저장됩니다.

- **CLASSIC** — 캔버스 도형으로 그린 원래 그래픽
- **ENHANCED** — OpenAI 이미지 모델로 생성한 8bit 픽셀아트 스프라이트 (`src/assets/sprites/*.webp`, 빌드 시 `dist/index.html`에 인라인)

픽셀아트는 윤곽선이 깨지지 않도록 화면 크기에 맞는 정수 배율(작은 화면에서는 정확히 1/2)로만 그립니다. 그래서 창 크기에 따라 유닛의 겉보기 크기가 조금 달라집니다(판정 크기는 그대로).

스프라이트를 다시 만들려면:

```bash
OPENAI_API_KEY=sk-... npm run sprites                         # 없는 것만 생성 + 후처리
OPENAI_API_KEY=sk-... npm run sprites -- --only tank --force  # 특정 스프라이트 재생성
npm run sprites -- --process-only                             # art/raw-8bit 원본으로 후처리만 다시
```

블루 팀 그림만 생성하고, 레드/중립 색상은 후처리에서 팀 색만 바꿔 만듭니다. 후처리는 생성된 그림의 픽셀 격자를 찾아 칸 하나를 이미지 픽셀 하나로 옮깁니다(리사이즈 없음). 프롬프트는 `scripts/gen-sprites.mjs`의 `SPRITES` 목록에 있습니다. 스프라이트 파일이 없으면 해당 대상은 자동으로 CLASSIC 도형으로 그려집니다(폭탄·총알은 항상 도형).

구조와 마일스톤은 [PLAN.md](PLAN.md) 참조.
