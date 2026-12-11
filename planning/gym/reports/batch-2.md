# 산타 체육관 그림 2묶음 검수

초기 산타의 체형을 포근하고 자연스럽게 다시 만들고, 16장의 얼굴 크기와 발바닥 기준을 맞췄다. 1·7·8단계의 두 자세와 6단계 힘자랑 자세를 다시 생성했고, 나머지 9장은 기존 원화 전체를 다시 정렬했다.

[정면·힘자랑 비교](batch-2-compare.png) · [남색·크림색·검은 실루엣 비교](batch-2-proof.png)

## 측정과 검수

- 산타 원화 16장은 1216×1664 투명 PNG다. 각 장은 ImageGen 결과 한 장에서 그림 전체만 등비로 옮기고 확대·축소했다. 발바닥을 y=1540에 놓고 코끝을 가로 중앙에 맞췄다.
- 확대 눈금에서 양 눈의 중심을 표시해 가로 거리를 얼굴 크기의 기준으로 삼았다. 정렬 뒤 눈 간격은 약 71~76px이다. 발바닥과 전신 높이는 알파 128 이상 기준이다.
- 기본 자세의 모자부터 발바닥까지 높이는 1단계 1360px, 8단계 1430px로 약 5% 차이다. 채색과 실루엣에서 1단계는 낮고 부드러운 어깨, 7~8단계는 두꺼운 팔과 넓은 가슴, 좁아지는 허리가 읽힌다. 중간 단계는 체형 변화가 점진적이다.
- 체형 1B의 팔은 가슴 높이에 두어 가볍게 힘을 내보는 모습으로 바꿨다. 8B의 더 과장된 시도는 얼굴을 맞추면 키가 크게 뛰고 여백이 사라져, 같은 키 흐름을 유지하는 앞선 결과를 사용했다. 2B에는 휘청하는 동작선이 있다.

| 원화 | 채택 시도 | 생성 횟수 | 눈 간격(px, 약) | 높이(px) | 발바닥 y |
| --- | ---: | ---: | ---: | ---: | ---: |
| [santa-t1-a](../art-source/santa-t1-a.png) | 5 | 5 | 73.5 | 1360 | 1540 |
| [santa-t1-b](../art-source/santa-t1-b.png) | 5 | 5 | 73.3 | 1360 | 1540 |
| [santa-t2-a](../art-source/santa-t2-a.png) | 1 | 1 | 73.1 | 1370 | 1540 |
| [santa-t2-b](../art-source/santa-t2-b.png) | 1 | 1 | 71.0 | 1381 | 1540 |
| [santa-t3-a](../art-source/santa-t3-a.png) | 1 | 1 | 74.5 | 1380 | 1540 |
| [santa-t3-b](../art-source/santa-t3-b.png) | 1 | 1 | 73.5 | 1380 | 1540 |
| [santa-t4-a](../art-source/santa-t4-a.png) | 1 | 1 | 75.1 | 1390 | 1540 |
| [santa-t4-b](../art-source/santa-t4-b.png) | 1 | 1 | 74.3 | 1390 | 1540 |
| [santa-t5-a](../art-source/santa-t5-a.png) | 2 | 2 | 74.2 | 1400 | 1540 |
| [santa-t5-b](../art-source/santa-t5-b.png) | 3 | 3 | 74.4 | 1400 | 1540 |
| [santa-t6-a](../art-source/santa-t6-a.png) | 3 | 3 | 73.7 | 1410 | 1540 |
| [santa-t6-b](../art-source/santa-t6-b.png) | 4 | 4 | 74.3 | 1410 | 1540 |
| [santa-t7-a](../art-source/santa-t7-a.png) | 4 | 4 | 76.4 | 1420 | 1540 |
| [santa-t7-b](../art-source/santa-t7-b.png) | 4 | 4 | 74.6 | 1421 | 1540 |
| [santa-t8-a](../art-source/santa-t8-a.png) | 5 | 4 | 71.5 | 1430 | 1540 |
| [santa-t8-b](../art-source/santa-t8-b.png) | 4 | 5 | 75.4 | 1430 | 1540 |

## 다시 생성한 그림의 프롬프트

설정화와 기존 게임 그림을 참고했다. 8A는 넓은 어깨 형태를 유지하기 위해 이전 생성본도 참고했다. 아래는 채택한 그림의 실제 프롬프트다. 나머지 9장은 이번 수정에서 재생성 없이 전체 정렬만 조정했다.

### santa-t1-a

> Create a single full-body early-game Santa from the Santa face, suit, warmth and gold embroidery in reference one. This is a traditional jolly, softly stocky Santa with a full belly and fully padded, pillowy coat, normal filled-out sleeves and naturally broad enough shoulders, warm rosy cheeks, and two sturdy boots. Give him a comfortable rounded body from chest through hips, like a cheerful older person with an ordinary build. The later characters will have a stronger V shape and more prominent shoulders. Keep the reference's exact facial landmark spacing, face scale and Santa identity. He stands square and comfortably upright, mittened hands near his hips, elbows slightly bent while relaxed. Paint a whole new sprite from scratch in the same oil-painted storybook style, front facing, tall 2:3 1024 by 1536 canvas, ample transparent margins, no floor, shadow, motion lines or letters.

### santa-t1-b

> Create a single full-body early-game Santa from the Santa face, suit, warmth and gold embroidery in reference one. This is a traditional jolly, softly stocky Santa with a full belly and fully padded, pillowy coat, normal filled-out sleeves and naturally broad enough shoulders, warm rosy cheeks, and two sturdy boots. Give him a comfortable rounded body from chest through hips, like a cheerful older person with an ordinary build. The later characters will have a stronger V shape and more prominent shoulders. Keep the reference's exact facial landmark spacing, face scale and Santa identity. He playfully lifts his mittened hands to chest level, elbows bent comfortably near his sides, smiling as if amused by the effort. Paint a whole new sprite from scratch in the same oil-painted storybook style, front facing, tall 2:3 1024 by 1536 canvas, ample transparent margins, no floor, shadow, motion lines or letters.

### santa-t6-b

> Full-body 1024 by 1536 portrait, single Santa on transparent canvas, generous clear side margins and no clipping. An original warm hand-painted storybook sprite for a Santa growth game. Use the provided Santa as the same man. Keep exactly the reference face scale: the same horizontal distance between the eyes, the same cheek width and nose size, the same white beard and pointed fur-trimmed cap. Keep his standing height essentially the same, with at most a very small rise from longer legs and a straighter posture at the late tiers. Do not make the face smaller relative to the canvas. Facial hair, clothing and expression are hand-painted; no floor, shadow, floating marks, text, frame, logos, or cape. This is late strength tier 6 of eight. Show the increased strength by a broader lifted chest and thick, rounded sleeves, smoothly narrowing toward the belt. All curves are drawn through the original intact red Santa suit and its cloth, with mittens and boots on. Preserve the reference head width and redraw the body around it; express strength through horizontal bulk, not a smaller head, long legs or an exaggerated stature. A proud front-facing double flex with mittens by the temples and elbows partly lowered and inside the natural shoulder span. Both boots grounded and left/right shoulders square. Paint the entire full-body figure in one pass.

### santa-t7-a

> Full-body 1024 by 1536 portrait, single Santa on transparent canvas, generous clear side margins and no clipping. An original warm hand-painted storybook sprite for a Santa growth game. Use the provided Santa as the same man. Keep exactly the reference face scale: the same horizontal distance between the eyes, the same cheek width and nose size, the same white beard and pointed fur-trimmed cap. Keep his standing height essentially the same, with at most a very small rise from longer legs and a straighter posture at the late tiers. Do not make the face smaller relative to the canvas. Facial hair, clothing and expression are hand-painted; no floor, shadow, floating marks, text, frame, logos, or cape. This is late strength tier 7 of eight. Show the increased strength by substantially broader squared shoulders, thick arms and legs, a steady wide stance, and a full chest narrowing toward the belt. All curves are drawn through the original intact red Santa suit and its cloth, with mittens and boots on. Preserve the reference head width and redraw the body around it; express strength through horizontal bulk, not a smaller head, long legs or an exaggerated stature. Relaxed front-view standing pose, arms lowered without straining, centered weight, both boots planted on a shared invisible baseline. Paint the entire full-body figure in one pass.

### santa-t7-b

> Full-body 1024 by 1536 portrait, single Santa on transparent canvas, generous clear side margins and no clipping. An original warm hand-painted storybook sprite for a Santa growth game. Use the provided Santa as the same man. Keep exactly the reference face scale: the same horizontal distance between the eyes, the same cheek width and nose size, the same white beard and pointed fur-trimmed cap. Keep his standing height essentially the same, with at most a very small rise from longer legs and a straighter posture at the late tiers. Do not make the face smaller relative to the canvas. Facial hair, clothing and expression are hand-painted; no floor, shadow, floating marks, text, frame, logos, or cape. This is late strength tier 7 of eight. Show the increased strength by substantially broader squared shoulders, thick arms and legs, a steady wide stance, and a full chest narrowing toward the belt. All curves are drawn through the original intact red Santa suit and its cloth, with mittens and boots on. Preserve the reference head width and redraw the body around it; express strength through horizontal bulk, not a smaller head, long legs or an exaggerated stature. A proud front-facing double flex with mittens by the temples and elbows partly lowered and inside the natural shoulder span. Both boots grounded and left/right shoulders square. Paint the entire full-body figure in one pass.

### santa-t8-a

> Draw a complete new level-eight Santa in 2:3 portrait on genuine transparent background. Image 1 is the face reference, preserve that facial scale very closely, especially distance between eyes, the broad cheeks, the size of the hat and flowing cream beard. Image 2 is the build reference: match its exceptionally broad square shoulders and full chest, thick sleeves, tapered belt, thick legs and gold embroidery. Make that same massive torso visually clear in a warm, friendly figure with the normal-sized face from image 1. The man is only a little taller than in image 1 and must not look like a pinhead or have stretched legs. Hands relaxed near the sides of the hips, arms visibly thick and shoulders square with a high horizontal line. Both boots planted. Paint the entire red velvet costume, fur, matching face and body as a fresh full-body original, all inside the canvas margins. No floor, cast shadow, lettering, extra graphics, exposed muscles or logos.

### santa-t8-b

> Full-body 1024 by 1536 portrait, single Santa on transparent canvas, generous clear side margins and no clipping. An original warm hand-painted storybook sprite for a Santa growth game. Use the provided Santa as the same man. Keep exactly the reference face scale: the same horizontal distance between the eyes, the same cheek width and nose size, the same white beard and pointed fur-trimmed cap. Keep his standing height essentially the same, with at most a very small rise from longer legs and a straighter posture at the late tiers. Do not make the face smaller relative to the canvas. Facial hair, clothing and expression are hand-painted; no floor, shadow, floating marks, text, frame, logos, or cape. This is late strength tier 8 of eight. Show the increased strength by the broadest square shoulders, a deeply filled chest, muscular sleeves thicker than all previous tiers and a sturdy pair of legs, with a clear waist taper under the belt. Add fine gold embroidery along the cream trim. All curves are drawn through the original intact red Santa suit and its cloth, with mittens and boots on. Preserve the reference head width and redraw the body around it; express strength through horizontal bulk, not a smaller head, long legs or an exaggerated stature. A proud front-facing double flex with mittens by the temples and elbows partly lowered and inside the natural shoulder span. Both boots grounded and left/right shoulders square. Paint the entire full-body figure in one pass.
