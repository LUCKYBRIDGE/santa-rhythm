# 산타 체육관 그림 4묶음 검수

순록 체형 1·3·4·5·6·7·8의 썰매 뒷모습 7장. 체형 2는 기존 게임 그림을 쓴다.

[단계별 비교](batch-4-compare.png) · [배경과 실루엣 검수](batch-4-proof.png)

- 각 장을 한 번에 통째로 생성하고 같은 비율로 620×620에 담았다. 기존 썰매의 구도에 맞춰 산타 뒷모습, 자루, 중앙 썰매와 순록 두 마리를 확인했다. 7·8단계는 앞 단계와 비교해 뿔과 몸의 차이를 더 보이게 다시 만들었다.
- 기존 게임에서 쓰는 선물 출발점 (310, 570)과 지도 기준 y=428을 새 이미지에 옮겼다. 기존 러너와 썰매 테두리를 새 이미지에 대응시켜 추정한 값이며, 실제 연주·지도 연결 시 적용할 수 있다.

| 원화 | 생성 횟수 | 채택 시도 | 선물 출발점 x, y | 지도 기준 y |
| --- | ---: | ---: | --- | ---: |
| [sleigh-r1](../art-source/sleigh-r1.png) | 1 | 1 | 311, 569 | 428 |
| [sleigh-r3](../art-source/sleigh-r3.png) | 1 | 1 | 307, 574 | 433 |
| [sleigh-r4](../art-source/sleigh-r4.png) | 1 | 1 | 309, 572 | 430 |
| [sleigh-r5](../art-source/sleigh-r5.png) | 1 | 1 | 309, 575 | 439 |
| [sleigh-r6](../art-source/sleigh-r6.png) | 1 | 1 | 309, 579 | 441 |
| [sleigh-r7](../art-source/sleigh-r7.png) | 2 | 2 | 310, 572 | 429 |
| [sleigh-r8](../art-source/sleigh-r8.png) | 2 | 2 | 311, 570 | 427 |

## 사용한 프롬프트

초안은 [그림 목록](../art-manifest.json)에 아래 지시를 더했다. 체형별 순록 원화는 같은 단계의 정면 생성본 전체를 참고했다.

> Keep the original rear view and exact visual count: two matching reindeer side by side facing away, Santa's face and muzzle invisible, wide sleigh runner at the bottom, and sack of gifts behind Santa facing the viewer. Place the sleigh on the central vertical axis with clear transparent margins on every side. Use a square canvas.

아래는 다시 생성한 그림의 실제 프롬프트다.

### sleigh-r7

> Draw the complete game sprite in warm painterly storybook style from behind, following reference one for Santa, sleigh and sack with gifts. Use reference two for the same broad tier-seven antlers on TWO reindeer side by side, looking strictly away. Their tree-like antlers visibly spread farther to either side than at the preceding level, with multiple distinct curved branches, leaving an empty gap between the two antler crowns. Put the ornate full runner centered at the lower edge and the two complete reindeer at the top. Keep the middle sack visible against the red suit. Brown reindeer bodies with sturdy legs from behind. Keep the matching framing and 1:1 canvas fully transparent outside the entire sprite. No shadows, background, glow or writing. Redraw the entire scene as one new illustration.

### sleigh-r8

> Create a complete new square transparent game sprite seen strictly from behind. Image 1 is the previous sleigh stage: use the same broad antler span, exact rear view and two matching reindeer side by side. For this final stage, make each reindeer's shoulders and thighs obviously fuller, slightly broaden and enrich its crown of branching antlers beyond image 1, and add a tiny warm star point on the outermost tip of each side. Image 2 is the original classic sleigh: use its recognizable red and gold rails and cream-fur Santa coat, gift sack and parcels, centered over the lower runner. Two reindeer only, both facing away, and no visible faces. Keep the full silhouette inside clean transparent margins, no backdrop, lettering, floor or shadow. Paint the whole scene together as a new warm textured oil-painted storybook illustration.
