// 산타 체육관 그림 73장의 목록(planning/gym/art-manifest.json)을 만든다.
// 장마다 파일, 생성 크기, 완성 크기, 참고 그림, 완성된 영어 프롬프트, 정렬 기준점이 들어 있다.
// 규칙과 순서는 planning/santa-gym-art.md, 사용법은 skills/santa-gym-art/SKILL.md.
// 실행: node tools/gym_art_manifest.mjs  (목록을 고치면 이 파일을 고치고 다시 실행한다)
import { writeFileSync, mkdirSync } from "node:fs";

const SOURCE = "planning/gym/art-source";
const STYLE_REFS = ["assets/art/sleigh.webp", "assets/art/santa-delivery-result.webp", "planning/world/art/arrival-santa.webp"];

const BASE = "Painterly storybook illustration for a cozy Christmas mobile game, matching the reference images' warm oil-paint style with soft brush strokes, cream fur and soft golden rim light. Genuine transparent background, no floor, no shadow, no text, no letters or numbers, no frame, no border. The whole subject inside the canvas with a generous transparent margin.";
const CHARACTER = "Single character, full body, facing the viewer straight on, standing on an invisible baseline near the bottom of the canvas, centered, portrait canvas. Expressive friendly face, readable silhouette at small size.";

// 산타(2026-12-11 다시 정함, 설계 3절): 옷이 부풀지 않고 자세와 윤곽으로 힘이 붙는다. 단계마다 표정이 바뀐다.
const SANTA_LOOK = "A jolly grandfatherly Santa Claus, white curly beard, rosy cheeks, plain red velvet suit with cream fur trim, black belt with a simple gold buckle, plain red mittens, black boots, red hat with fur pom-pom.";
const SANTA_RULES = "The suit is fitted cloth, never padded, quilted, puffy or inflated; strength is never shown by making the coat or belly bigger. Strength is shown by posture and outline: a lifted chest, squared shoulders, a belt cinched at a narrowing waist, arms held a little away from the body and a wider, firmer stance. The suit stays fully on and intact, with no visible muscles, veins or abs. No gold patterns or embroidery on the coat, mittens or hem unless this stage asks for it. Always cute and warm, cartoon exaggeration, never a realistic bodybuilder.";
const SANTA_TIERS = [
  ["헐렁 산타", "a gently rounded grandfather with softly sloped shoulders about 1.6 head-widths wide, a soft belly, a comfortable coat that drapes naturally, slightly rounded posture, feet close together", "a shy, gentle closed-mouth smile"],
  ["포근 산타", "a round soft belly and rounded shoulders about 2.0 head-widths wide, relaxed upright posture, feet a little apart", "a warm closed-mouth smile with crinkled eyes"],
  ["탄탄 산타", "the belly smaller and the back straighter, shoulders straightening to about 2.3 head-widths, the belt now marks a slightly narrower waist, sleeves starting to fill, feet hip-width apart", "determined eyes and a firm closed-mouth smile"],
  ["힘센 산타", "chest lifted and filling the front of the coat, shoulders about 2.7 head-widths, a clearly cinched waist at the belt, thicker arms held slightly away from the body, legs a little longer and sturdier", "a confident closed-mouth grin"],
  ["근육 산타", "the first clear V-shaped torso: square shoulders about 3.1 head-widths, a lifted chest, thick upper arms filling the sleeves, a narrow cinched waist, a wider planted stance", "a sly lopsided grin, mouth closed"],
  ["장사 산타", "a bold storybook strongman: squared shoulders about 3.5 head-widths, proud barrel chest tapering sharply to the belt, forearms about 0.8 head-widths, long sturdy legs in a wide stance, very upright", "a proud cheerful smile with the chin up"],
  ["거인 산타", "a dramatically broad-shouldered silhouette about 4.0 head-widths across, forearms as wide as his head, a sharply tapered waist, thick long legs in a steady wide stance", "a hearty open-mouthed laugh"],
  ["전설의 근육산타", "the most heroic silhouette in the series: enormous square shoulders about 4.4 head-widths, the widest lifted chest tapering sharply to the belt, forearms wider than the head, legs thick and planted; only at this stage, thin gold embroidery runs along the cream fur trim and the buckle shines", "a playful wink with a big closed-mouth smile"],
];
// 순록(2026-12-11 다시 정함, 설계 3절): 아기 순록이 자라 단단하고 늠름한 어른 순록이 된다. 4분의 3 측면, 네 발.
const REINDEER_LOOK = "A reindeer character with warm brown fur, a cream chest, cream neck fur and cream muzzle, an ordinary dark brown nose (never red), natural brown antlers, and a red harness strap with a row of small gold bells around the neck.";
const REINDEER_VIEW = "Single reindeer, full body, three-quarter side view: the body is turned toward the viewer's left so the side of the torso, all four legs and all four hooves are visible, the head turned slightly toward the viewer. Natural four-legged reindeer anatomy and proportions. Hooves on an invisible baseline near the bottom of the canvas, body centered, portrait canvas.";
const REINDEER_RULES = "Gentle closed-mouth smile, no teeth, no open mouth. Never standing on the hind legs, no human-like hands, arms, thighs or poses. Strength is shown by a deeper chest, thicker neck, shoulder hump, cream neck mane, straight sturdy legs and larger antlers, not by visible muscles or veins. Warm storybook style, rounder and friendlier than a realistic deer, but clearly a real reindeer. Not resembling any famous reindeer character.";
const REINDEER_TIERS = [
  ["아기 순록", "a newborn fawn: small body, long slender slightly wobbly legs, soft fluffy coat, tiny velvet antler buds", "a baby face: very large round eyes, a short round muzzle, a rounded forehead, curious"],
  ["꼬마 순록", "a young calf: body filling out and rounded, short two-tined antlers", "a child face: large eyes, short muzzle, bright happy smile"],
  ["씩씩 순록", "a yearling: firmer legs, fuller chest, three-tined antlers", "a youthful face: eyes a little smaller and the muzzle a little longer than the calf, brave"],
  ["튼튼 순록", "a young adult: deep chest, thick neck, sturdy straight legs, four-tined antlers", "a young adult face: clearer jaw and face lines, longer muzzle, confident eyes"],
  ["힘센 순록", "an adult: broad deep chest, a shoulder hump, the cream neck mane beginning, wide spreading antlers", "an adult face: long muzzle, defined face, proud calm eyes"],
  ["질주 순록", "a powerful adult: full cream neck mane, barrel chest, straight thick legs, large antlers with forward brow tines", "an adult face: proud, as if facing a fresh wind"],
  ["하늘 순록", "a majestic stag in his prime: thick neck mane, deep chest, large tree-like branching antlers, faint starlight dust on the hooves", "a mature face: calm, noble and dignified"],
  ["전설의 별빛 순록", "the largest and most majestic stag: grand sweeping antlers with a tiny star sparkle at each tip, a thin gold rim on the bell harness", "a mature noble face: serene, proud gaze"],
];
// 완성 크기: 높이는 발굽부터 귀 끝까지(뿔 제외), 머리 폭은 머리의 가로 폭. 1024×1536 캔버스, 발굽 y=1440.
// 생성 결과 전체를 같은 비율로 줄이거나 키워 이 높이에 맞춘다. 그래서 단계가 오를수록 순록과 머리가 실제로 커진다.
const REINDEER_HEIGHTS = [520, 600, 680, 750, 810, 860, 900, 940];
const REINDEER_HEADS = [150, 165, 180, 195, 205, 215, 225, 235];
// 산타 완성 크기: 1216×1664 캔버스, 발바닥 y=1540, 코끝 x=608. 눈 간격 74px(얼굴 크기)는 모든 단계에서 같고,
// 키(장화 바닥~모자 끝)는 자세가 펴지고 다리가 길어져 단계마다 조금씩 커진다. 생성 결과 전체를 눈 간격에 맞춰 확대·축소한다.
const SANTA_HEIGHTS = [1300, 1320, 1340, 1365, 1390, 1410, 1430, 1450];
const santaSize = i => `Draw Santa large and comfortably filling the frame with side margins. ${i === 0 ? "" : "Compared with the previous stage reference, the head and face stay exactly the same size while he stands taller and straighter, the legs a little longer and sturdier, and the shoulders wider. "}Never shrink the head to make the body look bigger. At a 300-pixel in-game height the stage must read from the silhouette alone.`;
const SANTA_POSE = {
  a: tier => [
    "standing comfortably, arms hanging loosely by the coat, weight even on both feet",
    "standing relaxed, arms slightly away from the body",
    "standing upright, chest a little lifted, mittens loosely closed",
  ][tier - 1] ?? "standing tall and proud, chest lifted, shoulders back, arms held away from the body, fists loosely closed, feet planted wide",
  b: tier => [
    "trying a modest double-arm flex with low bent elbows, both boots planted",
    "trying to flex both arms but wobbling a little, cute effortful face",
  ][tier - 1] ?? "proud flex pose, both arms raised to the sides with elbows bent and mittens near the head, chest out, feet planted wide",
};
const REINDEER_POSE = {
  a: () => "standing calmly on all four hooves",
  b: tier => tier <= 2
    ? "a playful little spring on all four legs, front hooves just off the ground, still clearly a four-legged animal"
    : tier <= 6
      ? "a proud pose: head held high, chest out, one front leg bent and lifted, the other three hooves on the ground"
      : "a majestic proud pose: head held high, one front leg bent and lifted, neck mane slightly flowing, the other three hooves on the ground",
};
// The generator fills the frame at every stage, so the prompt gives only proportions (head width ÷ height).
// The real size comes afterward from scaling the whole image to REINDEER_HEIGHTS (see the art brief: 3묶음).
const reindeerSize = i => `Draw the reindeer large and comfortably filling the frame height with margins. Proportion for this stage: the head is about ${Math.round(REINDEER_HEADS[i] / REINDEER_HEIGHTS[i] * 100)} percent as wide as the height from the hooves to the ear tips (antlers not counted). Do not shrink the head to make the body look bigger; a grown reindeer has a big, strong head. All antler tips inside the canvas.`;

// 자세 B는 같은 단계 자세 A와 **같은 인물·동물**이어야 한다. 자세 A를 첫 참고 그림으로 넣고 이 문장을 붙인다.
const SAME_AS_A = kind => kind === "santa"
  ? "The first reference image is this exact Santa at this exact stage in pose A. Draw the identical character in a new pose: the same head size and shape, face, eye size and spacing, nose, beard length and shape, hat, body width, shoulder width, sleeve and leg thickness, height, suit details and colors. Only the pose changes; do not reinterpret the body proportions."
  : "The first reference image is this exact reindeer at this exact stage in pose A. Draw the identical animal in a new pose: the same head size and shape, face, eye size and spacing, muzzle length, ears, antler shape and number of tines, body length and depth, leg length and thickness, neck mane, fur colors and harness. Only the pose changes; do not reinterpret the proportions.";

const items = [];
const add = item => items.push(item);

// 묶음 1 · 산타 설정화(체형 2, 자세 A). 2026-12-11 다시 그린다: 금색 무늬, 입 벌린 웃음, 배경 빛이 모든 단계로 옮겨 갔다.
const SANTA_ANCHOR = i => ({ noseX: 608, feetY: 1540, eyeSpan: 74, eyeSpanTolerance: 3, scaleWholeTo: "eyeSpan", height: SANTA_HEIGHTS[i], tolerance: "±4%" });
add({ id: "santa-sheet", batch: 1, title: "설정화 · 정면 산타(체형 2, 자세 A)", file: `${SOURCE}/santa-sheet.png`,
  generate: "1024x1536", final: "1216x1664", references: STYLE_REFS, anchor: SANTA_ANCHOR(1),
  prompt: `${BASE} ${CHARACTER} ${SANTA_LOOK} Growth stage 2 of 8, ${SANTA_TIERS[1][1]}. Face: ${SANTA_TIERS[1][2]}. Pose: ${SANTA_POSE.a(2)}. No glow, halo or colored light behind him. ${santaSize(0)} ${SANTA_RULES}` });

// 묶음 2 · 정면 산타 체형 1~8 × 자세 A·B. 1A → 1B → 2A …의 순서(앞 단계 A가 다음 단계 A의 참고 그림).
SANTA_TIERS.forEach(([name, body, face], i) => {
  const tier = i + 1;
  for (const pose of ["a", "b"]) {
    const previous = tier > 1 ? [`${SOURCE}/santa-t${tier - 1}-a.png`] : [];
    add({ id: `santa-t${tier}-${pose}`, batch: 2, title: `산타 체형 ${tier} ${name} · 자세 ${pose.toUpperCase()}`,
      file: `${SOURCE}/santa-t${tier}-${pose}.png`, generate: "1024x1536", final: "1216x1664",
      references: pose === "b" ? [`${SOURCE}/santa-t${tier}-a.png`, `${SOURCE}/santa-sheet.png`] : [`${SOURCE}/santa-sheet.png`, ...previous],
      anchor: pose === "a" ? SANTA_ANCHOR(i) : { noseX: 608, feetY: 1540, matchA: `santa-t${tier}-a`, scaleWholeTo: "eyeSpanOfA" },
      prompt: `${pose === "b" ? SAME_AS_A("santa") + " " : ""}${BASE} ${CHARACTER} ${SANTA_LOOK} The same Santa as the reference sheet (same face, beard, hat and suit colors), shown at growth stage ${tier} of 8, growing from a soft, slightly shy grandfather into a proud, legendary strongman. Body: ${body}. Face: ${face}. Pose: ${SANTA_POSE[pose](tier)}. ${santaSize(i)} ${SANTA_RULES}` });
  }
});

// 묶음 3 · 순록(4분의 3 측면): 설정화 1장 + 체형 1~8 × 자세 A·B. 2026-12-11 전부 다시 그린다.
add({ id: "reindeer-sheet", batch: 3, title: "설정화 · 순록(체형 2, 자세 A)", file: `${SOURCE}/reindeer-sheet.png`,
  generate: "1024x1536", final: "1024x1536", references: STYLE_REFS,
  anchor: { centerX: 512, feetY: 1440, height: REINDEER_HEIGHTS[1], headWidth: REINDEER_HEADS[1], tolerance: "±5%", scaleWholeTo: "height" },
  prompt: `${BASE} ${REINDEER_VIEW} ${REINDEER_LOOK} Growth stage 2 of 8, ${REINDEER_TIERS[1][1]}; ${REINDEER_TIERS[1][2]}. Pose: ${REINDEER_POSE.a()}. ${reindeerSize(1)} ${REINDEER_RULES}` });
REINDEER_TIERS.forEach(([name, body, face], i) => {
  const tier = i + 1;
  for (const pose of ["a", "b"]) {
    const previous = tier > 1 ? [`${SOURCE}/reindeer-t${tier - 1}-a.png`] : [];
    add({ id: `reindeer-t${tier}-${pose}`, batch: 3, title: `순록 체형 ${tier} ${name} · 자세 ${pose.toUpperCase()}`,
      file: `${SOURCE}/reindeer-t${tier}-${pose}.png`, generate: "1024x1536", final: "1024x1536",
      references: pose === "b" ? [`${SOURCE}/reindeer-t${tier}-a.png`, `${SOURCE}/reindeer-sheet.png`] : [`${SOURCE}/reindeer-sheet.png`, ...previous],
      anchor: pose === "a"
        ? { centerX: 512, feetY: 1440, height: REINDEER_HEIGHTS[i], headWidth: REINDEER_HEADS[i], tolerance: "±5%", scaleWholeTo: "height" }
        : { centerX: 512, feetY: 1440, matchA: `reindeer-t${tier}-a`, scaleWholeTo: "headWidthOfA" },
      prompt: `${pose === "b" ? SAME_AS_A("reindeer") + " " : ""}${BASE} ${REINDEER_VIEW} ${REINDEER_LOOK} The same reindeer as the reference sheet (same fur colors, nose, harness and bells), shown at growth stage ${tier} of 8, growing from a baby fawn into a sturdy, majestic adult. Body: ${body}. Face: ${face}. ${tier > 1 ? "Compared with the previous stage reference, the body is sturdier and more grown-up and the face a little more mature; keep the head in natural proportion to the body, never relatively tiny. " : ""}Pose: ${REINDEER_POSE[pose](tier)}. ${reindeerSize(i)} ${REINDEER_RULES}` });
  }
});

// 묶음 4 · 썰매 뒷모습(순록 체형 2는 지금 그림을 쓴다)
for (const tier of [1, 3, 4, 5, 6, 7, 8]) {
  add({ id: `sleigh-r${tier}`, batch: 4, title: `썰매 뒷모습 · 순록 체형 ${tier} ${REINDEER_TIERS[tier - 1][0]}`,
    file: `${SOURCE}/sleigh-r${tier}.png`, generate: "1024x1024", final: "620x620",
    references: ["assets/art/sleigh.webp", `${SOURCE}/reindeer-t${tier}-a.png`, `${SOURCE}/reindeer-sheet.png`],
    report: ["썰매 바닥 가운데 기준점(지금 그림의 x 50%, y 92%) 620×620 좌표", "썰매 위치 기준점(지금 그림의 위쪽 69%) 높이"],
    prompt: `${BASE} Game sprite matching the first reference image in composition and style: seen from behind, Santa (back view, red hat and suit, the same as the reference) sits in a red and gold sleigh with a burlap gift sack tied with a red bow and a few wrapped presents; two reindeer seen from behind fly ahead at the top, red reins running from the reindeer to the sleigh. Redraw the whole scene; do not copy any part of the reference. The two reindeer are the reindeer of the second reference image seen from behind, with its body and antlers at this stage: ${REINDEER_TIERS[tier - 1][1]}. Natural brown antlers. Four-legged reindeer anatomy. Brown noses, red harness with gold bells. If the antlers need room, place the sleigh a little lower. Antler tips fully visible.` });
}

// 묶음 5 · 방 배경과 기구·메달 카드
const ROOM = "A cozy North Pole gym interior seen from the front: warm wooden floor, soft warm lamps, a large window with a snowy night outside, garlands. The lower center is an empty open floor where two characters will stand. The left wall and floor are empty spots for Santa's equipment, the right wall and floor are empty spots for the reindeer's equipment. No people, no animals, no equipment, no text.";
add({ id: "room", batch: 5, title: "체육관 방 배경", file: `${SOURCE}/room.png`, generate: "1086x1448", final: "1086x1448",
  references: STYLE_REFS, opaque: true,
  prompt: `Painterly storybook illustration for a cozy Christmas mobile game, matching the reference images' warm oil-paint style, full opaque background scene, portrait canvas. ${ROOM}` });
add({ id: "room-gold", batch: 5, title: "체육관 방 배경 · 둘 다 레벨 50(금빛)", file: `${SOURCE}/room-gold.png`, generate: "1086x1448", final: "1086x1448",
  references: [`${SOURCE}/room.png`, ...STYLE_REFS.slice(0, 1)], opaque: true,
  prompt: `Painterly storybook illustration for a cozy Christmas mobile game, full opaque background scene, portrait canvas, the same room layout and camera as the first reference image, newly painted as a celebration version: golden garlands, gold trim on the walls, warm golden glow and a few floating golden sparkles. ${ROOM}` });

const PROPS = [
  [2, "a pair of small red-and-gold dumbbells", "a wicker basket full of fresh carrots"],
  [5, "a plate of Christmas cookies with a glass of milk", "a small wooden wall rack hanging a red harness strap with gold bells"],
  [7, "a coiled candy-cane striped jump rope", "a small sled-pulling training tire with a red rope"],
  [10, "a bronze medal hanging on a red ribbon, embossed with a flexing Santa silhouette", "a bronze medal hanging on a red ribbon, embossed with a hoof print"],
  [12, "a snowman-shaped punching bag hanging from a small wooden stand", "a short curved section of snowy running track with lane lines"],
  [17, "a pull-up bar shaped like a red brick chimney", "a small hurdle made of fluffy white clouds on golden legs"],
  [20, "a silver medal hanging on a red ribbon, embossed with a flexing Santa silhouette", "a silver medal hanging on a red ribbon, embossed with a hoof print"],
  [24, "a pair of big heavy dumbbells with candy-red plates", "a star-shaped bale of golden hay"],
  [27, "a workout bench shaped like a small red-and-gold sleigh", "an arched window with green aurora glowing outside"],
  [30, "a gold medal hanging on a red ribbon, embossed with a flexing Santa silhouette", "a gold medal hanging on a red ribbon, embossed with a hoof print"],
  [34, "a barbell with two iceberg-shaped weights", "a pennant flag with a comet emblem on a short pole"],
  [40, "an iridescent rainbow medal hanging on a red ribbon, embossed with a flexing Santa silhouette", "an iridescent rainbow medal hanging on a red ribbon, embossed with a hoof print"],
  [44, "a weight plate shaped like a crescent moon", "a small hanging ceiling ornament of a constellation: five golden stars linked by thin golden lines"],
  [47, "a cute elf coach plush doll wearing a whistle", "a large hanging ceiling ornament of a constellation: many golden stars linked by thin golden lines, fuller than a small one"],
  [50, "a legendary golden trophy topped with a tiny flexing Santa figure", "a legendary golden trophy topped with a golden hoof print and a star"],
];
for (const [level, santa, reindeer] of PROPS) {
  for (const [side, thing] of [["santa", santa], ["reindeer", reindeer]]) {
    add({ id: `item-${level}-${side}`, batch: 5, title: `기구 · 레벨 ${level} ${side === "santa" ? "산타" : "순록"} 쪽`,
      file: `${SOURCE}/item-${level}-${side}.png`, generate: "1024x1024", final: "512x512", references: STYLE_REFS.slice(0, 1),
      prompt: `${BASE} Single game prop: ${thing}. Three-quarter view from slightly above, centered with a 10% transparent margin, readable at small size.` });
  }
}

const manifest = {
  about: "산타 체육관 그림 목록. 규칙: planning/santa-gym-art.md. 사용법: skills/santa-gym-art/SKILL.md. 이 파일은 tools/gym_art_manifest.mjs가 만든다.",
  rule: "한 장 = 이미지 생성 한 번의 결과 전체. 허용 후처리: 전체 이동·확대·축소, 바깥 여백, 배경 지우기. 부분 붙이기·부분 변형·인페인팅·합성·시트 오려 쓰기 금지.",
  batches: { 1: "산타 설정화", 2: "정면 산타", 3: "순록 설정화와 체형", 4: "썰매 뒷모습", 5: "방과 기구" },
  count: items.length,
  items,
};
mkdirSync("planning/gym", { recursive: true });
writeFileSync("planning/gym/art-manifest.json", `${JSON.stringify(manifest, null, 2)}\n`);
console.log(`planning/gym/art-manifest.json: ${items.length}장`, Object.entries(manifest.batches).map(([b, n]) => `${b} ${n} ${items.filter(i => i.batch === Number(b)).length}`).join(" · "));
