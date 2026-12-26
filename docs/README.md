---
title: 기획 문서 색인
status: current
updated: 2026-12-18
dependencies: []
---

# 연구실 드림팀 — 기획 문서

게임 기획을 계층별로 나눠 관리한다. 위 문서일수록 짧고 안정적이고, 아래로 갈수록 구체적이다.

```text
L0 Game Vision       → 00-overview/game-overview.md
L1 Design Pillars    → 00-overview/design-pillars.md
L2 Gameplay Loops    → 01-gameplay/core-loop.md, meta-loop.md
L3 Systems           → 02-systems/      (card-trading.md, 나머지는 필요할 때 생성)
L4 Content           → 콘텐츠 데이터 원본 + 03-content/ (필요할 때)
L4 Balance           → 05-balance/      (peak-and-fun.md: 수치 진단과 조정 제안)
L5 Technical Design  → 08-technical/    (아직 없음)
L6 Tasks             → 문서 밖 Issue / Backlog
```

## 현재 문서

| 문서 | 내용 | 상태 |
|---|---|---|
| [Game Overview](00-overview/game-overview.md) | 게임 전체 요약, 범위 | draft |
| [Design Pillars](00-overview/design-pillars.md) | 의사결정 기준 후보 5개, 충돌 시 우선순위 후보 | draft |
| [Core Loop](01-gameplay/core-loop.md) | 드래프트 한 판, 검증할 가설 H1~H4 | draft |
| [Meta Loop](01-gameplay/meta-loop.md) | 팩·도감·베스트 XI·9경기, 검증할 가설 H5~H8 | draft |
| [카드 거래](02-systems/card-trading.md) | 온라인 거래소: 제안·수락·정산 규칙 | draft |
| [정점과 재미](05-balance/peak-and-fun.md) | 정점의 정의, 이정표별 도달 일수·코인·병목, 필러별 재미 진단, 조정 제안 7개 | draft |
| [Decision Log](99-decisions/) | 큰 결정 15건 (DEC-0001 ~ 0015) | — |

## 표기와 원칙

- **표기:**
  - **[확정]** 사용자가 결정함
  - **[현재]** 지금 웹 프로토타입의 동작. 유지할지는 검증 대상이다
  - **[가설]** 검증 전 가정
  - **[미정]** 열린 질문
- **문서 상태:** `draft` · `current` · `deprecated`
- **Link, Don't Copy:** 같은 규칙은 한 곳에만 쓰고 다른 곳은 링크한다.
- **파생 수치:** 판단에 꼭 필요한 계산값(확률, 평균 평점 등)만 적고, 기준일과 계산 방법을 함께 적는다. 예: "2026-12-18 데이터 기준, 봇 드래프트 1,500판".
- **역할 분리:** 문서는 지금 사양이고, 결정의 이유는 `99-decisions/`에 둔다. 할 일 목록은 문서에 두지 않는다.
- **기획과 기술 분리:** 기획 문서에는 무엇을, 왜를 쓴다. 어떻게(코드 구조)는 `08-technical/`에 쓴다.

## 원본 위치 (지금의 웹 프로토타입)

- **콘텐츠 데이터:** [game/data.js](../game/data.js) — 선수, 포지션, 대회 기록, 능력치 조정, 등급 구간, 뽑기 가중치. 카드 능력치는 표가 아니라 이 데이터로 매번 계산된다.
- **경제 수치:** 드래프트 보상, 스핀 비용, 상점·팩 가격, 미션·출석·업적·쿠폰 보상은 [game/logic.js](../game/logic.js)에, 9경기 순위 보상은 [game/sim.js](../game/sim.js)에 있다. 콘텐츠 데이터로 모을지는 [DEC-0007](99-decisions/DEC-0007-web-prototype-then-unity.md)의 데이터 분리와 함께 정한다 **[미정]**.
- **구현 사양:** [SPEC.md](../SPEC.md) — 웹 프로토타입을 만들 때 쓴 사양서다. 게임 규칙과 기술 세부가 섞여 있다. 시스템 문서(`02-systems/`)와 기술 문서(`08-technical/`)로 나뉠 때까지 규칙의 참조처로 쓴다. SPEC과 코드가 다르면 코드가 원본이다.

기획 문서에는 이 숫자들을 복사하지 않는다.

## 큰 미정 사항 (링크만)

- Unity 대상 기기, 배포 범위 → [Game Overview](00-overview/game-overview.md#platform)
- 선수 본인의 동의, 실명·능력치 노출 범위 → [P1](00-overview/design-pillars.md#p1-우리-대회-우리-사람들)
- 카드 선택의 고민 만들기 (H1이 실패하면 무엇을 바꿀지) → [Core Loop](01-gameplay/core-loop.md#open-questions)
- 5강 이후 사본의 쓰임, 엔드게임, 동료와 비교, 대회가 끝난 뒤, 능력치가 바뀔 때의 진행 → [Meta Loop](01-gameplay/meta-loop.md#open-questions)
- 플레이테스트 대상과 방법 → [Core Loop](01-gameplay/core-loop.md#open-questions)
- 콘텐츠 데이터 형식 → [DEC-0007](99-decisions/DEC-0007-web-prototype-then-unity.md)
- 필러 확정, 충돌 시 우선순위 → [Design Pillars](00-overview/design-pillars.md)

## 시스템 문서 후보 (`02-systems/`)

만든 문서: [card-trading](02-systems/card-trading.md). 나머지는 해당 시스템의 기획을 바꾸거나 Unity로 옮길 때 하나씩 만든다.

| 후보 | 다룰 내용 |
|---|---|
| card-rating | 카드, 에디션, 능력치 규칙, 등급 |
| draft | 스핀, 카드 4장, 리롤, 진행 보장, 배치, 포메이션, 픽 영향 미리보기 |
| team-evaluation | 케미, 팀 평점 |
| rarity-odds | 등급별 가중치, 행운 부적, MOM 티켓, 스핀·카드 팩 확률표, 공개 연출 |
| economy | 코인이 들어오는 곳과 나가는 곳 |
| shop-packs | 아이템, 등급별 카드 팩, 오늘의 스카우트 |
| collection | 도감(영구 소유), 카드를 얻는 곳, 사본 수, 선수 강화 |
| best-xi | 베스트 XI 갱신, 교체, 평점 목표 |
| cup-simulation | 9경기 시뮬레이션, 공식 기록 보상, 결과 공유 |
| retention | 일일 미션, 출석, 업적, 쿠폰 |
| playtest-data | 가설 검증용 플레이 데이터 |
| tournament-data | 실제 대회 결과가 들어오는 방식 |
