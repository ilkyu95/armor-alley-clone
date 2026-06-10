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

구조와 마일스톤은 [PLAN.md](PLAN.md) 참조.
