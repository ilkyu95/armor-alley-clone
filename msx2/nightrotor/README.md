# NIGHT ROTOR — MSX2 테스트 게임

MSX2 개발 툴체인과 하드웨어 기능을 검증하기 위한 작은 슈팅 게임입니다. 전체 계획은 [PLAN.md](../PLAN.md)에 있습니다.

![screenshot](docs/screenshot.png)

## 실행

`dist/nightrotor.rom`을 MSX2 에뮬레이터에 카트리지로 넣습니다.

- openMSX: `openmsx -machine C-BIOS_MSX2 -cart dist/nightrotor.rom`
- WebMSX(브라우저): https://webmsx.org 에 ROM 파일을 끌어다 놓기

## 조작

| 키 | 동작 |
|---|---|
| 커서키 / 조이스틱 | 헬리콥터 이동 |
| 스페이스 / 버튼 1 | 시작, 발사 |

적을 맞히면 10점, 부딪히면 라이프가 줄고 3번 부딪히면 게임 오버입니다. 적을 잡을수록 출현 간격이 짧아집니다.

## 빌드

```
apt-get install pasmo openmsx xvfb   # openmsx, xvfb는 실행/테스트용
make          # dist/nightrotor.rom
make run      # openMSX로 실행
make test     # 헤드리스 스모크 테스트 → build/smoke/ 에 스크린샷
```
