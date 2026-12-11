# 산타 체육관 그림 1묶음 검수

| 그림 | 원화 | 생성 횟수 | 제작 및 검수 |
| --- | --- | ---: | --- |
| 산타 · 체형 2, 자세 A | [santa-sheet.png](../art-source/santa-sheet.png) | 1 | 생성 결과 전체를 그대로 저장. 전신, 온전한 옷, 둥근 배와 어깨, 양팔을 내린 자세. 얼굴은 약간 기울어 미소 짓는다. |
| 순록 · 체형 2, 자세 A | [reindeer-sheet.png](../art-source/reindeer-sheet.png) | 2 | 두 번째 생성 결과 전체를 그대로 저장. 갈색 코, 붉은 띠와 금방울, 두 갈래 뿔, 정면에서 구분되는 발굽 네 개. 첫 결과는 몸통이 옆으로 돌아가 뒷발 하나가 가려졌다. |

- 두 원화는 1024×1536 투명 PNG다. 모서리 네 곳의 알파는 모두 0이다. 발바닥과 발굽의 가장 아래 픽셀은 알파 128 이상 기준으로 각각 y=1517, y=1505였다. 1묶음 목록에는 정렬 목표가 없다. 앵커 오차 ±8px 검사는 2·3묶음에서 적용한다.
- [비교 이미지](batch-1-compare.png)는 산타(왼쪽)와 순록(오른쪽)의 실루엣을 높이 300px로 줄여 남색과 크림색 위에 놓았다. 두 배경에서 바닥·그림자·글자·흰 테두리가 보이지 않았고, 의복과 털로 체형이 드러났다.
- 다음 묶음의 기준으로 삼을 산타 얼굴과 붉은 코트, 순록 얼굴과 뿔·목 장식을 확인한다.

## 생성 프롬프트

산타와 순록 첫 시도에는 [목록](../art-manifest.json)의 프롬프트를 그대로 사용했다. 두 그림 모두 목록의 기존 게임 그림 세 장을 참고했다. 순록 두 번째 시도에는 정면에서 발굽 네 개가 읽히도록 아래 전문을 사용했다.

> Painterly storybook illustration for a cozy Christmas mobile game, matching the reference images' warm oil-paint style with soft brush strokes, cream fur and soft golden rim light. Genuine transparent background, no floor, no shadow, no text, no letters or numbers, no frame, no border. The whole subject inside the canvas with a generous transparent margin. Single character, full body, facing the viewer straight on, standing on an invisible baseline near the bottom of the canvas, centered, portrait canvas. Expressive friendly face, readable silhouette at small size. A friendly young reindeer, warm brown fur, cream chest and muzzle, an ordinary brown nose (never red), red harness strap with a row of small gold bells around the neck, bright round eyes. Standing on four legs facing the viewer, small two-tined antlers, cheerful smile. Strength is shown by body silhouette and fur volume only, no visible muscles or veins. Round, friendly storybook style, not a realistic deer, not resembling any famous reindeer character. Strict front-view character model pose: center the head and chest over the body's midline. Face and torso both look straight into the camera. Keep the left and right sides balanced. Draw an anatomically coherent stance with exactly four distinct, grounded hooves visible: the front pair under the chest and one rear hoof visible just outside each front leg. Keep the rump and tail aligned behind the torso, so there is no visible side view of the body. Each antler has only two tips.
