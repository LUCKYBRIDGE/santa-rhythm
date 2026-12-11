# 산타 체육관 그림 5묶음 검수

기본 방과 금빛 방 2장, 산타와 순록 기구·메달 30장.

[방과 기구 전체 비교](batch-5-compare.png) · [밝고 어두운 배경 비교](batch-5-proof.png)

- 방 2장은 각자 생성한 전체 3:4 구도를 그대로 저장했다. 같은 구도의 창, 보이는 벽면, 실내 바닥을 유지했고 금빛 방은 조명과 금 장식이 더 밝다.
- 기구·메달은 각자 생성한 전체를 512×512 투명 PNG로 줄였다. 밝은 크림색과 어두운 남색에서 테두리와 말려 들어가는 여백을 봤고, 메달의 양각에는 산타 또는 발굽 그림이 들어갔다. 44레벨 별자리 장식은 다섯 별, 47레벨 장식은 더 크고 촘촘하게 만들었다.

| 원화 | 최종 크기 | 생성 횟수 |
| --- | --- | ---: |
| [room](../art-source/room.png) | 1086x1448 | 1 |
| [room-gold](../art-source/room-gold.png) | 1086x1448 | 1 |
| [item-2-santa](../art-source/item-2-santa.png) | 512x512 | 1 |
| [item-2-reindeer](../art-source/item-2-reindeer.png) | 512x512 | 1 |
| [item-5-santa](../art-source/item-5-santa.png) | 512x512 | 1 |
| [item-5-reindeer](../art-source/item-5-reindeer.png) | 512x512 | 1 |
| [item-7-santa](../art-source/item-7-santa.png) | 512x512 | 1 |
| [item-7-reindeer](../art-source/item-7-reindeer.png) | 512x512 | 1 |
| [item-10-santa](../art-source/item-10-santa.png) | 512x512 | 1 |
| [item-10-reindeer](../art-source/item-10-reindeer.png) | 512x512 | 1 |
| [item-12-santa](../art-source/item-12-santa.png) | 512x512 | 1 |
| [item-12-reindeer](../art-source/item-12-reindeer.png) | 512x512 | 1 |
| [item-17-santa](../art-source/item-17-santa.png) | 512x512 | 1 |
| [item-17-reindeer](../art-source/item-17-reindeer.png) | 512x512 | 1 |
| [item-20-santa](../art-source/item-20-santa.png) | 512x512 | 1 |
| [item-20-reindeer](../art-source/item-20-reindeer.png) | 512x512 | 1 |
| [item-24-santa](../art-source/item-24-santa.png) | 512x512 | 1 |
| [item-24-reindeer](../art-source/item-24-reindeer.png) | 512x512 | 1 |
| [item-27-santa](../art-source/item-27-santa.png) | 512x512 | 1 |
| [item-27-reindeer](../art-source/item-27-reindeer.png) | 512x512 | 1 |
| [item-30-santa](../art-source/item-30-santa.png) | 512x512 | 1 |
| [item-30-reindeer](../art-source/item-30-reindeer.png) | 512x512 | 1 |
| [item-34-santa](../art-source/item-34-santa.png) | 512x512 | 1 |
| [item-34-reindeer](../art-source/item-34-reindeer.png) | 512x512 | 1 |
| [item-40-santa](../art-source/item-40-santa.png) | 512x512 | 1 |
| [item-40-reindeer](../art-source/item-40-reindeer.png) | 512x512 | 1 |
| [item-44-santa](../art-source/item-44-santa.png) | 512x512 | 1 |
| [item-44-reindeer](../art-source/item-44-reindeer.png) | 512x512 | 1 |
| [item-47-santa](../art-source/item-47-santa.png) | 512x512 | 1 |
| [item-47-reindeer](../art-source/item-47-reindeer.png) | 512x512 | 1 |
| [item-50-santa](../art-source/item-50-santa.png) | 512x512 | 1 |
| [item-50-reindeer](../art-source/item-50-reindeer.png) | 512x512 | 1 |

## 금빛 방 프롬프트

기본 방과 기구는 [목록](../art-manifest.json)의 프롬프트로 생성했다. 금빛 방은 기본 방 원화를 넣어 같은 구도를 지시했다.

> Painterly storybook illustration for a cozy Christmas mobile game, full opaque background scene, portrait canvas, the same room layout and camera as the first reference image, newly painted as a celebration version: golden garlands, gold trim on the walls, warm golden glow and a few floating golden sparkles. A cozy North Pole gym interior seen from the front: warm wooden floor, soft warm lamps, a large window with a snowy night outside, garlands. The lower center is an empty open floor where two characters will stand. The left wall and floor are empty spots for Santa's equipment, the right wall and floor are empty spots for the reindeer's equipment. No people, no animals, no equipment, no text. The first reference is an empty gym with the rounded snowy window centered above the wooden floor. Keep its same portrait framing, central window size and position, wall angles, and clear floor area. Warm gold on the existing trim and lamps, and fine gold garlands. Keep the same nighttime snow outside. No furniture, gym equipment, characters, or text. Output the complete new 3:4 portrait composition in one painting.
