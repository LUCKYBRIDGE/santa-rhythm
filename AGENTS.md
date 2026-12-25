# 리듬 산타 개발 지침

이어받는 작업이면 [HANDOFF.md](HANDOFF.md)에서 현재 상태와 다음 할 일을 먼저 확인한다. 이 폴더의 `project.godot`가 Godot 프로젝트 루트다. `ai_dev` 안에서 작업할 때는 상위 `../../AGENTS.md`도 읽는다. 웹이나 게임 화면을 바꾸면 상위 `../../docs/rules/design-rules.md`의 화면·컴포넌트·상태 기준을 적용한다.

## 수정할 위치

| 작업 | 먼저 볼 곳 |
| --- | --- |
| 선물배달 | `main.tscn`, `scripts/game.gd`, `scripts/rhythm_chart.gd`, `scripts/rhythm_judge.gd`, `assets/audio/` |
| 선물펀치 | [선물펀치 폴더](modes/gift_punch/)의 `DESIGN.md`, `IMPLEMENTATION.md`, `game.gd`, `round.gd` |
| 모드 선택과 웹 시작 | 네이티브는 `modes/mode_select.tscn`, 웹은 `web/shell.html`, 패키징은 `export_presets.cfg`와 `tools/export_web.py` |
| 공용 선물 지갑·손맛 | 지갑 규칙 `web/gift-wallet-core.mjs`, 저장 `web/gift-wallet.mjs`, Godot 연결 `modes/shared/gift_wallet.gd`, 진동·흔들림 `modes/shared/feel.gd`, 보조 글꼴 `modes/shared/fonts.gd`. 기준 문서는 [손맛과 화면 지침](planning/game-feel.md)과 `planning/world/contract.md` |
| 로그인·계정별 저장 | `planning/world/account.md`(정한 내용·규칙 파일 맞추기), 계정 확인 `web/santa-account.mjs`, 서버와 맞추기 `web/santa-sync.mjs`, 첫 화면 `web/account-panel.mjs`. 지갑·성장 규칙이나 지역 목표를 바꾸면 서버 사본도 함께 바꾼다 |
| 세계 배달 | `planning/world-delivery.md`에서 현재 상태를 확인한 뒤 `planning/world/`의 화면 규격, 저장 계약, 인수 조건을 읽는다. 웹 빌드에서는 `world/map/`으로 공개되며 공용 지갑에 저장한다. |
| 산타 체육관(산타·순록 키우기) | 설계와 결정은 `planning/santa-gym.md`(재미 장치는 `planning/santa-gym-fun.md`), 성장 규칙과 이름 표는 `web/santa-gym-core.mjs`(테스트 `tests/santa-gym.test.mjs`), 체육관 화면은 `web/gym-page.mjs`·`web/gym-page.css`(웹 셸 `?gym`, 재미 규칙 `web/santa-gym-fun.mjs`, 미리보기 `?gym&santa=EXP&reindeer=EXP&seen=L,L&today=2026-12-24&recent=punch`), 방·기구·산타·순록은 `web/gym3d/`의 코드 모델을 WebGL2로 그리고(그림 파일 없음, 테스트 `tests/gym3d.test.mjs`), 만졌을 때의 규칙과 대사는 `web/gym-touch.mjs`(테스트 `tests/gym-touch.test.mjs`), 첫 화면 얼굴·카드·대체 화면의 정지 그림은 모델을 고친 뒤 `python3 tools/gym_web_art.py`로 `web/gym/`에 다시 찍는다, 밸런스 측정은 `node tools/gym_balance.mjs`(하루 단위는 `--daily=20`). 옛 Blender 모델(`tools/gym_blender/`)과 원화(`planning/gym/art-source/`)는 참고용이다. 게임·지도의 썰매 그림은 `planning/santa-gym-art.md`와 [체육관 그림 스킬](skills/santa-gym-art/SKILL.md)을 따른다. "체육관 그림"으로 시작하는 입력은 이 스킬로 처리한다 |

## 작업과 검증

- [README의 로컬 개발 환경](README.md#로컬-개발-환경)에서 설치와 실행 방법을 확인한다. 게임과 에셋을 바꾸면 `make check`를 실행한다. 판정이나 입력 문제는 기존 `tests/`에 재현 조건을 추가한 뒤 고친다.
- 선물배달은 오디오 재생 시각을 기준으로 판정·음표·박자선을 맞춘다. 구간 연습과 일시정지 후 마디 재연주에서도 같은 기준을 쓴다. 선물펀치의 새 접촉, 마감 시각, 보상 1회 규칙은 `modes/gift_punch/IMPLEMENTATION.md`를 따른다.
- `docs/`는 GitHub Pages 산출물이다. 웹 UI는 `web/shell.html`에서 수정하고 `make web-build`로 `build/web-preview/`에 만든다. 메뉴와 펀치 안내는 엔진을 불러오기 전에 표시되며, 게임을 열면 공유 WASM과 선택한 모드의 PCK만 로드한다. Pages 산출물 갱신은 배포 준비에 포함된 경우에 수행한다.
- 게임 문자열에 새 한글을 넣으면 `make check`의 글꼴 검사가 빠진 글자를 알려 준다. 그때 `python3 tools/font_ui.py --source-dir <Pretendard-Medium/Bold.otf 폴더>`로 본문 글꼴을 다시 만든다. 화면 코드에서 글자 크기와 서체는 `modes/shared/fonts.gd`(`Fonts.step`, `Fonts.face_for`, `UI`·`BOLD`·`DISPLAY`)로만 정한다. UI 색·모서리·패널·버튼은 `modes/shared/ui_kit.gd`(`Kit.panel`, `Kit.card`, `Kit.inset`, `Kit.style_button`, 색 토큰)로만 만들고 새 `Color("#...")`를 쓰지 않는다. 웹 셸은 같은 값을 CSS 변수(`--gold`, `--r-medium` 등)로 쓴다. 연주 트랙·펀치 판·마을 그림의 색은 일러스트라 예외다. 패널 등장·버튼 누름·숫자 올리기·눈길 끌기는 `modes/shared/motion.gd`(`Motion.enter`, `count`, `breathe`)를 쓰고 효과 줄이기(`Motion.reduced`)를 따른다. 박자 표시 V는 음표=실선, 쉼표=점선(정해진 다섯 점 — 양 끝·아래 꼭짓점·두 팔 가운데, `scripts/beat_marks.gd`·`modes/gift_punch/board.gd`·웹 안내 SVG가 같은 규칙). 쉼표 박자 표시를 실선으로 바꾸지 않는다. 선물 이름은 어디서나 세 가지만 쓴다: **모은 선물**(펀치로 모음, 연주에 실음 · `owned`) → **보낼 선물**(연주로 배달한 것 중 지도에서 보낼 것 · `ready`) → **보낸 선물**(`dispatched`). "보유·연주에 쓸·지도에서 보낼·배달한·누적" 같은 다른 이름을 새로 만들지 않는다. 버튼 아이콘은 `assets/ui/icons`(로비 SVG와 같은 화풍, 48칸·둥근 4px 선)에 그려 `Kit.set_icon`으로 붙인다.
- 웹과 입력·화면 작업은 [플레이 검수 스킬](skills/santa-rhythm-playtest/SKILL.md)을 쓴다. 세계지도·공용 지갑·정산 변경은 [세계 배달 스킬](skills/santa-rhythm-world-delivery/SKILL.md)을 쓴다. 산타 체육관 그림을 만들 때는 [체육관 그림 스킬](skills/santa-gym-art/SKILL.md)을 쓴다. 체육관 안의 산타·순록·기구·방은 `web/gym3d/`의 코드를 고쳐서 만들고, 썰매 그림만 한 장씩 이미지 생성 한 번의 결과 전체로 만든다. 부분을 붙이지 않는다.
- 변경을 보고할 때 사용한 빌드·경로와 확인한 실제 상태를 적는다. 브라우저 모사와 휴대폰 실기기 검수 결과를 구분한다.
