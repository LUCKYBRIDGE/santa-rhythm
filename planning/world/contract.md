# 공용 선물 기록과 정산 계약 v1

이 문서는 후속 구현의 입출력과 실패 처리를 정한다. 아래 경로 중 `web/world/`와 공용 저장 모듈은 계획 경로다. 현재 공개판의 개인 최고기록과 분리해 추가한다.

## 연결할 곳

| 진입점 | 정산에 사용할 값 | 경계 |
| --- | --- | --- |
| [웹 메뉴](../../web/shell.html) | 공용 지갑 요약을 읽고 선택한 화면만 연다. 제안 경로는 `?view=world` | 메뉴에 Godot 엔진·PCK·지도 경계를 미리 요청하지 않는다. 지도만 열어도 엔진은 필요 없다. |
| [펀치 라운드](../../modes/gift_punch/round.gd), [결과](../../modes/gift_punch/game.gd) | 30초 완주 뒤 `data.gifts`가 획득한 묶음 수다. 3번 쳐서 연 상자 하나는 3묶음 | `opened_boxes`, 콤보, 점수, 자루 착지 콜백을 사용하면 값이 달라진다. 허공·시간 초과로 이미 획득한 수량을 차감하지 않는다. |
| [배달 판정](../../scripts/delivery_grade.gd), [곡 종료](../../scripts/game.gd) | `complete_round()`에서 최종 `judge.results`의 서로 다른 음표 ID 중 `Grades.delivered(grade)`를 만족한 개수 | 재생 중의 누적 이벤트를 정산하지 않는다. 마디 재개 후 판정이 바뀔 수 있다. 곡 ID `practice` 또는 비어 있지 않은 `active_section`은 무료. |
| [웹 내보내기](../../tools/export_web.py) | 새 공용 JS·지도 모듈·정적 데이터를 빌드 시 `docs/`로 복사하고 참조 버전을 맞춘다. | `web/`가 편집 원본이다. 기존 메뉴·두 PCK 분리를 그대로 테스트한다. Godot 네이티브 smoke 테스트에는 동일 계약의 메모리 어댑터를 쓴다. |

Godot → 웹 호출은 버전·요청 ID를 가진 비동기 메시지로 전달한다. JS가 IndexedDB 커밋 후 같은 ID의 응답을 돌려준다. 응답에는 `ok, code, operationId, revision, balances, receipt`를 둔다. 입력은 게임 중 프레임마다 전달하지 않는다. 결과 CTA가 먼저 화면을 바꿔도 미확인 성공을 표시하지 않는다.

## 저장 모델과 수량 규칙

모든 잔액의 단위는 **선물 1개**, 정산 입력의 단위는 필드명에 `bundles`로 구별한다. 금액은 0 이상의 안전한 정수만 허용한다. 어린이 합계부터 32비트 부호 정수 범위를 넘으므로 JS 비트 연산이나 Godot `PackedInt32Array`에 누적 수를 넣지 않는다. 백분율은 정수 나눗셈으로 계산한다.

| IndexedDB v1 스토어 | 키와 주요 필드 | 용도 |
| --- | --- | --- |
| profile | 단일 슬롯. `profileId, epoch, schemaVersion, datasetId, revision, owned, ready, dispatched, earnedBundles` | 새 프로필 생성과 최초 500만 개 지급은 하나의 트랜잭션. 기존 최고기록이 있어도 지갑이 아직 없으면 한 번만 지급. 읽기 오류는 새 기록으로 취급하지 않는다. |
| deliveries | `[areaId, cohortId]` → `sent` | 없는 행은 0. 활성 데이터의 목표를 넘는 값은 오류. 비율·별·일반 해금 상태는 이 표에서 파생한다. |
| operations | `operationId` → 종류, 정규화한 인자, 변경 전후 수량, 국가/연령, 완료 시각 및 결과 | 같은 ID와 같은 인자면 원래 영수증을 반환한다. 같은 ID로 다른 수량을 주면 거절한다. 이름·국명 번역은 저장 키에 쓰지 않는다. |
| runs | `runId` → 종류, 곡/채보 버전, 상한, 상태, 시작 세대, 정산용 결과 | 웹에서 발급. 상태는 진행·정산 대기·정산 완료·취소. 인게임 기록 갱신과 공용 지갑 정산을 분리한다. |

**보존식**은 `owned + ready + dispatched = 5,000,000 + earnedBundles × 10,000`, `dispatched = Σ deliveries.sent`이다. 연습·피버·점수·효과에 의한 추가 적립은 없다. 매 저장은 같은 데이터베이스의 단일 readwrite 트랜잭션 안에서 최신 잔액과 상한을 읽고, 관련 스토어와 revision을 함께 갱신한다. 외부 요청이나 애니메이션을 트랜잭션 중 기다리지 않는다.

| 명령 | 선행 조건 | 성공 시 변경 |
| --- | --- | --- |
| 시작/재개 | 정식 곡만 채보의 최대 음표 수만큼 보유. 한 프로필에 정식 배달은 하나만 진행하는 초안 | 시작에는 차감 없음. 다른 탭에서는 진행 중인 판을 안내하고 사용자가 `기존 판 끝내기`를 고르면 미정산 진행 판만 취소한다. 정산 대기 판은 먼저 정산한다. 취소된 탭의 늦은 종료 메시지는 거절한다. |
| 펀치 완주 | 정산 가능한 펀치 runId와 해당 판의 최종 묶음 수 | `owned += bundles × 10,000`, `earnedBundles += bundles`. 0묶음 완주도 종료 기록을 남긴다. |
| 정식 곡 완주 | 일치하는 곡·채보 버전, 0 ≤ 성공한 음표 수 ≤ 채보의 최대 수 | `owned -= n × 10,000`, `ready += n × 10,000`. 지갑과 판을 함께 마감. 재시도는 같은 영수증. |
| 지도에서 보내기 | 알려진 지역, 열린 연령대, 정수 `1 ≤ n ≤ min(ready, target − sent)` | `ready -= n`, `dispatched += n`, 해당 행 `sent += n`. 처음 도착·완료·해금 전환 여부를 같은 영수증에 기록. |
| 연습/중도 종료 | 연습 판 또는 완주 전 취소 | 지갑 변화 0. 같은 판 일시정지는 취소에 해당하지 않는다. |

저장 대기 중 새로고침을 고려해 최종 결과를 `runs`에 먼저 내구성 있게 기록한 뒤, 정산을 같은 ID로 재시도한다. 예시는 `finish/<runId>`, 지도는 보내기 동작 한 번에 생성한 UUID다. 앱 재시작 시 **기록된** 정산 대기부터 복구한다. 최초 쓰기 전에 기기가 종료되면 결과 복구를 보장할 수 없다. 다른 탭 알림은 화면 갱신용이며 정합성은 저장 트랜잭션이 보장한다.

## 목적지 배달과 판정 보너스 (2026-12-09 추가)

- **목적지.** 웹 로비의 `선물배달`은 먼저 목적지 고르기(`?go=delivery`, 추천 4곳·검색, 스크롤 없는 한 화면)를 띄우고 `?game=delivery&area=<areaId>`로 게임을 연다. 메뉴는 `window.xmasDestination = {areaId, name, target, sent}`를 엔진 시작 전에 둔다. 목적지 없이 연주하면 예전처럼 `보낼 선물`로 쌓인다.
- **시작.** `startRun({kind: "delivery", songId, areaId, target})`. 목적지는 시작 때 고정되고, 다른 `areaId`로 정산하면 `RUN_CONFLICT`.
- **정산.** `finishRun(runId, bundles, areaId, grade)`. 보유에서 `bundles`를 싣고, 판정 보너스 `bonusBundles = trunc(bundles × 비율)`를 더한다. 비율은 `perfect +30% · great +20% · good +10% · okay 0 · bad −10%`(`GRADE_BONUS`). 실린 `(bundles + bonusBundles) × 1만` 중 목적지 어린이가 남은 만큼(`target − sent`)은 그 나라에 바로 도착하고 나머지는 `보낼 선물`이 된다. 영수증 `arrival = {areaId, amount, sent, target, firstArrival, completed, unlocked}`.
- **보존식 확장.** `owned + ready + dispatched = 5,000,000 + (earnedBundles + bonusBundles) × 10,000`. `bonusBundles`는 음수일 수 있다(썰매에서 떨어진 선물). 백업 검사는 판정별 보너스 재계산, 보너스 합계, 정산 도착분을 지역 합계에 포함해 확인한다.
- **곡 난이도 배수 (2026-12-09 추가).** 곡마다 난이도 ★1~★5(`SONG_LEVELS`)와 배수(`LEVEL_PERCENT` 100·120·150·180·220%)가 있다. 정산은 `실리는 묶음 = bundles × 난이도% × (100 + 판정%) / 10000`. 늘어나는 쪽은 내림, 줄어드는 쪽은 0 쪽으로 올림하고, 차이(`bonusBundles`)를 보존식에 더한다. 영수증에 `levelPct`를 남긴다. 판정(`grade`)을 보내지 않는 예전 게임 화면의 정산은 100%·보너스 0으로 처리하고, 백업 검사는 `levelPct`가 100(이전 기록) 또는 그 곡의 현재 값일 때만 받는다. 곡 목록·음표 수(`SONG_LIMITS`)와 난이도는 `web/gift-wallet-core.mjs`와 `modes/shared/gift_wallet.gd`에 같이 있고, 지갑 테스트가 두 표를 채보 파일과 맞춰 본다.
- **빠르기 (2026-12-25 추가).** `startRun`에 `speed`(100·125·150·175·200·250·300, 없으면 100)를 넣는다. `levelPct = 난이도% × SPEED_BONUS[speed]%`를 십의 자리로 반올림한다(`levelPercent(songId, speed)`). 100이 아닐 때만 `run.speed`와 영수증 `speed`에 남기고, 백업 검사와 거래 다시 계산은 그 `speed`로 `levelPct`를 확인한다. 같은 runId에 다른 `speed`를 보내면 `RUN_CONFLICT`. 새 곡이나 `speed`가 든 영수증은 예전 규칙 서버가 거절하므로 **계정 서버의 규칙 사본을 게임보다 먼저 배포한다**.
- **세계지도에서 출발.** 지도의 나라 패널에 `여기로 배달 가기`(→ `../../?game=delivery&area=<id>`)를 붙이는 일은 지도 연출 작업과 합친 뒤 한다.

## 산타·순록 힘 (2026-12-11 추가)

성장 규칙은 [산타 체육관 설계](../santa-gym.md)와 `web/santa-gym-core.mjs`가 정하고, 지갑은 정산할 때 그 값을 쓴다.

- **프로필 칸.** `santaExp`, `reindeerExp`(묶음 단위, 줄지 않음). 보존식에는 들어가지 않는다. 칸이 없는 예전 프로필은 `santaExp = earnedBundles`, `reindeerExp = (ready + dispatched) / 1만`으로 읽고, 다음 정산부터 칸을 저장한다. `summarize`가 두 값을 돌려준다.
- **펀치.** `bundles`는 연 상자 묶음 수다. `모은 묶음 = floor(bundles × 산타 힘%)`, `owned += 모은 묶음 × 1만`, `earnedBundles += bundles`, 늘어난 몫(`strengthBundles`)은 `bonusBundles`에 더한다. `santaExp += 모은 묶음`.
- **곡 시작.** `startRun({kind: "delivery", songId, loadBundles})`. `loadBundles`는 음표 수의 100·150·200%(내림) 셋 중 하나이고, 없으면 음표 수다. 시작하려면 `loadBundles × 1만`을 보유해야 한다. 같은 runId로 다른 양을 보내면 `RUN_CONFLICT`.
- **곡 정산.** `bundles`는 성공한 음표 수다. `실은 묶음 = floor(loadBundles × bundles / 음표 수)`만 보유에서 빠지고 못 맞힌 몫은 남는다. `배달 = 실은 × 난이도% × (100 + 판정%) × 순록 힘%`(늘면 내림, 줄면 0 쪽), 차이는 `bonusBundles`. `reindeerExp += 배달`(별로예요로 떨어진 선물은 빠진다).
- **오늘의 기운 (2026-12-22 추가).** 기기 시계의 날짜마다 처음 쌓는 경험치를 산타 300, 순록 700까지 두 배로 쌓는다(`VIGOR_CAP`). 경험치에만 붙고 선물·보존식·배수 계산에는 들어가지 않는다. 프로필 `vigor {day, santa, reindeer}`가 그날 쓴 몫이고, 영수증에는 `day`와 `vigorExp`를 남긴다. `exp.after`에는 기운 몫이 들어 있다. `summarize`의 `vigorLeft {santa, reindeer}`는 오늘 남은 몫이다. `day`가 없는 예전 영수증은 기운이 없던 판이다. 백업 검사는 영수증 순서대로 날짜별 상한을 다시 계산해 `vigorExp`가 다르면 `history`, 프로필의 `vigor`가 다르면 `growth`로 거절한다.
- **영수증.** 펀치·곡 모두 `strengthPct, strengthBundles, exp {kind, before, after}, level {from, to, gained, leveledUp, tierChanged, medal, nextPercent}`. 곡은 `loadBundles, loadedBundles`를 더한다. `gifts`는 늘 실제로 모으거나 배달한 양이다.
- **백업 검사.** 정산 영수증을 `revision` 순서로 다시 계산해 그 시점 경험치의 배수, 실은 양, 보너스가 맞는지 보고, 끝 경험치가 프로필과 같은지 본다(실패 이유 `history`, `growth`). `strengthPct`가 없는 예전 영수증은 100%·음표당 1묶음으로 본다.
- **Godot.** 웹 지갑만 성장을 적용한다. 네이티브 메모리 지갑(`apply_local`)은 예전 규칙 그대로다. `start_run(..., load_bundles)`로 실을 양을 넘기고, 양은 곡 시작 화면에서 고른다.

## 오류, 백업, 차후 로그인

- `INSUFFICIENT_STOCK / OVER_TARGET / LOCKED_COHORT`는 아무것도 쓰지 않는다. 최신 상태와 한도를 다시 읽고 수량을 수정하게 한다. `ALREADY_SETTLED`에 해당하는 동일 요청은 성공 영수증 재표시다. 해금 축하·진동은 재생하지 않는다.
- `SAVE_UNAVAILABLE / QUOTA`는 “이 기기에 기록하지 못했어요”와 재시도를 표시한다. 조용히 메모리 저장이나 500만 개 초기화로 넘어가지 않는다. 무료 연습은 유지한다. 사이트 데이터 삭제·다른 브라우저·다른 기기는 로컬 기록을 자동으로 공유하지 않는다.
- 백업 JSON에는 `format("santa-gift-wallet-backup"), schemaVersion, datasetId, exportedAt, profile, deliveries, operations` 및 정산 완료 판(`runs`, 중복방지용)을 담는다. 진행 판은 지갑에 아직 아무것도 바꾸지 않았으므로 빼고 내보낸다(구현: `buildBackup`). v1 백업 범위는 **세계 배달 지갑과 지도**다. 기존 게임 최고기록과 설정의 포함 여부는 별도 기능으로 설명한다.
- 가져오기 전에 크기·버전·알려진 ID·중복 키·정수 범위·두 보존식·잠긴 성인 기록·거래 이력과 최종 잔액을 검증한다. 실패 시 기존 DB에 쓰지 않는다. 성공 전 현재/백업의 날짜·잔액·완료 지역을 비교하고 현재 기록 다운로드와 `이 백업으로 교체`를 제공한다. 합산 복원은 허용하지 않는다. 구현은 `checkBackup(data, { targets })`(실패 이유 `format·version·dataset·profile·balance·locked·delivery·history`)이고, 메인 메뉴의 `선물 기록 백업 · 불러오기`가 지도 자료(`world/map/data/regions.mjs`)의 어린이 목표를 함께 넘겨 알려진 지역·목표 초과·완료 수까지 본다. 크기 한도는 20MB.
- 복원은 하나의 트랜잭션으로 기존 데이터를 교체하고 로컬 `epoch`를 새로 발급한다. 이전 세대의 탭·판·전송 요청은 거절한다(`restoredProfile`, `wallet.restore`). 다른 탭에는 `restored: true`가 붙은 변경 알림이 간다. 단순 새로고침으로 세대가 변하지 않는다. 새 스키마를 읽지 못하는 구버전 탭에는 새로고침 안내만 제공한다.
- 추후 계정 연결 시 `profileId`와 거래 ID로 같은 기록의 재전송을 구분한다. 서버 권한과 서로 다른 지갑의 병합 규칙은 별도 설계한다. 로컬 기록은 플레이어가 수정할 수 있어 공개 순위의 신뢰 근거로 사용하지 않는다.

## 인구 자료와 지도 결합

데이터 버전 제안은 `wpp2024-2026-tgo202601-v1`. [UN WPP](https://population.un.org/wpp/)의 7월 1일 단일 연령 중위 추계와 [토고 보정 안내](https://population.un.org/wpp/assets/Files/WPP2024_Release-Note-rev1.pdf)를 따른다. 연도나 인구를 자동 교체하면 완료한 나라가 다시 열릴 수 있으므로 같은 프로필에는 목표 버전을 고정한다. 새 자료는 명시적 이전 계획과 함께 도입한다.

1. `Time=2026, Variant=Medium, LocTypeID=4`를 선택한다. `LocID`를 세 자리 문자열로 보관한다. 지도 도형의 ISO 코드와 별도 대응표를 둔다. 유엔 코드와 지도 공급자 코드를 무조건 같다고 가정하지 않는다.
2. `PopTotal` 단위는 천 명이므로 십진수로 1,000을 곱해 정수 인원으로 변환한다. `768` 토고의 101개 연령 행은 보정본으로 교체한다. 237곳 모두 0~99 및 100+가 한 번씩 있는지 확인한다.
3. 연령대 키는 `child, youth, mature, middle, senior` 순서다. 범위는 0–17 / 18–34 / 35–49 / 50–64 / 65+. 성인 경계는 이번 집계의 시범 규격이다. 어린이 합은 2,403,157,988명이다. 원본 세계 합계에 토고 보정이 반영되지 않아 지역별 합계를 사용한다.
4. 배포용 지역 레코드는 `areaId, koName, aliases, cohortTargets, anchorLonLat, shapeIds`를 갖는다. 한 지역에 여러 도형을 연결할 수 있다. 도형이 없으면 수동 검수한 경위도 핀과 목록으로 반드시 도달한다. 경계 자료 선택 시 버전·라이선스·귀속 문구와 237행 대응표를 같이 커밋한다. 첫 버전은 인구 추계에 따른 게임 목표라는 설명을 제공한다.
5. `sent=0 → 0%`, 정확히 목표 도달 → `100%`, 이외 `floor(sent × 10,000 / target)`을 0.01% 단위로 표시한다. 양수지만 내림값이 0이면 `0.01% 미만`. 인구 0인 성인 그룹은 ‘해당 인원 없음’으로 전송 불가, 통계 분모에서도 제외한다. 어린이 해금 검사는 237개 행이 모두 로드되고 양수 목표와 실제 수량이 같은지 본다. 기기 표시값을 비교하지 않는다.
6. 세계 배달률은 연령대별 `Σ sent / Σ target`이다. 어린이 완료 전 성인 전송 요청은 저장 계층에서도 거절한다. 237번째 완료 후 어린이에게 보낸 수를 성인 지갑이나 지역 기록으로 복사하지 않는다. 성인 배달은 같은 보낼 선물을 사용한다.

[예시 값](examples.json)의 인구 배열은 위 연령대 키 순서, 샘플은 교황청(336)·대한민국(410)·토고(768)·투발루(798)다. 표본은 실제 자료이고 화면 시안의 플레이 기록은 가상이다. 인구를 그리는 공식 지도 파일은 이번 설계에 포함하지 않았다.
