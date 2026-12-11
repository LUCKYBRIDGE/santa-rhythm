// 산타 체육관 그림 73장의 목록(planning/gym/art-manifest.json)을 만든다.
// 장마다 파일, 생성 크기, 완성 크기, 참고 그림, 완성된 영어 프롬프트, 정렬 기준점이 들어 있다.
// 규칙과 순서는 planning/santa-gym-art.md, 사용법은 skills/santa-gym-art/SKILL.md.
// 실행: node tools/gym_art_manifest.mjs  (목록을 고치면 이 파일을 고치고 다시 실행한다)
import { writeFileSync, mkdirSync } from "node:fs";

const SOURCE = "planning/gym/art-source";
const STYLE_REFS = ["assets/art/sleigh.webp", "assets/art/santa-delivery-result.webp", "planning/world/art/arrival-santa.webp"];

const BASE = "Painterly storybook illustration for a cozy Christmas mobile game, matching the reference images' warm oil-paint style with soft brush strokes, cream fur and soft golden rim light. Genuine transparent background, no floor, no shadow, no text, no letters or numbers, no frame, no border. The whole subject inside the canvas with a generous transparent margin.";
const CHARACTER = "Single character, full body, facing the viewer straight on, standing on an invisible baseline near the bottom of the canvas, centered, portrait canvas. Expressive friendly face, readable silhouette at small size.";

const SANTA_LOOK = "A jolly grandfatherly Santa Claus, white curly beard, rosy cheeks, red velvet suit with cream fur trim, black belt with gold buckle, red mittens, black boots, red hat with fur pom-pom.";
const SANTA_RULES = "The suit stays fully on and intact; strength is shown only by the silhouette of the clothing, with no visible muscles, veins or abs. Always cute and warm, cartoon exaggeration, never a realistic bodybuilder.";
// 순록(2026-12-11 다시 정함, 설계 3절): 아기 순록이 자라 단단하고 늠름한 어른 순록이 된다. 4분의 3 측면, 네 발.
const REINDEER_LOOK = "A reindeer character with warm brown fur, a cream chest, cream neck fur and cream muzzle, an ordinary dark brown nose (never red), natural brown antlers, and a red harness strap with a row of small gold bells around the neck.";
const REINDEER_VIEW = "Single reindeer, full body, three-quarter side view: the body is turned toward the viewer's left so the side of the torso, all four legs and all four hooves are visible, the head turned slightly toward the viewer. Natural four-legged reindeer anatomy and proportions. Hooves on an invisible baseline near the bottom of the canvas, body centered, portrait canvas.";
const REINDEER_RULES = "Gentle closed-mouth smile, no teeth, no open mouth. Never standing on the hind legs, no human-like hands, arms, thighs or poses. Strength is shown by a deeper chest, thicker neck, shoulder hump, cream neck mane, straight sturdy legs and larger antlers, not by visible muscles or veins. Warm storybook style, rounder and friendlier than a realistic deer, but clearly a real reindeer. Not resembling any famous reindeer character.";
const SANTA_TIERS = [
  ["헐렁 산타", "a healthy, gently rounded grandfather with softly sloped shoulders and a comfortable red coat that drapes naturally over his body. Keep a full warm face, relaxed wrists, a soft belly, and naturally sturdy legs. He should look at ease in his clothes, without pinched limbs, a gaunt face, or an exaggeratedly baggy fit"],
  ["포근 산타", "round soft belly and rounded shoulders about 2.0 head-widths wide, exactly like the reference sheet, warm smile"],
  ["탄탄 산타", "belly smaller, shoulders straightening to about 2.3 head-widths, sleeves starting to fill, determined eyes"],
  ["힘센 산타", "chest filling the suit, thick arms, waist looks narrower at the belt, shoulders about 2.7 head-widths, confident grin"],
  ["근육 산타", "the first clear superhero-like V-shaped torso: square shoulders about 3.1 head-widths, a lifted chest, thick upper arms filling the sleeves, and a narrower waist under the belt; sly grin"],
  ["장사 산타", "bold storybook superhero physique, squared shoulders about 3.5 head-widths and thick sleeves, proud barrel chest tapering sharply to the waist, forearms about 0.8 of the head width; cheerful and upright"],
  ["거인 산타", "dramatically broad-shouldered superhero silhouette, about 4.0 head-widths across the squared shoulders, sleeves built around forearms as wide as his head, thick legs and a steady wide stance; hearty laugh"],
  ["전설의 근육산타", "most heroic silhouette in the series: enormous square shoulders about 4.4 head-widths, widest lifted chest tapering sharply to the belt, forearms wider than the head, legs thick and planted to support his oversized torso; thin gold embroidery along the intact fur trim, winking with a big smile"],
];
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
const SANTA_SLEEVE_WIDTHS = [0.35, 0.42, 0.50, 0.60, 0.72, 0.85, 1.00, 1.10];
const SILHOUETTE = "At a 300-pixel in-game height, the body build must read from the solid dark silhouette alone. Preserve the reference head width and head-to-feet scale; keep the whole character inside the frame as the body spreads sideways. Make the requested body proportions clear through the outer contours.";
const SANTA_HEIGHTS = [1360, 1370, 1380, 1390, 1400, 1410, 1420, 1430];
const SANTA_GROWTH = "At a 300-pixel in-game height, the body build must read from the silhouette. Keep the same face scale, especially eye spacing and cheek width, at every stage. Keep height close to the reference, allowing a small increase from a straighter stance. Use shoulder, chest and arm volume to show strength. Keep the full figure visible with clear side margins.";
const SANTA_POSE = {
  a: tier => [
    "standing comfortably with arms casually lowered by the coat, warm smile and even weight on both feet",
    "standing relaxed, arms slightly away from the body",
  ][tier - 1] ?? "standing relaxed and confident, arms slightly away from the body",
  b: tier => [
    "trying a modest double-arm flex with low bent elbows and a warm amused smile, both boots planted, no drawn motion marks",
    "trying to flex both arms but wobbling a little, cute effortful face",
  ][tier - 1] ?? "proud flex pose, both arms raised to the sides with elbows bent and mittens near the head, chest out",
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

// 묶음 1 · 설정화
add({ id: "santa-sheet", batch: 1, title: "설정화 · 정면 산타(체형 2, 자세 A)", file: `${SOURCE}/santa-sheet.png`,
  generate: "1024x1536", final: "1024x1536", references: STYLE_REFS,
  prompt: `${BASE} ${CHARACTER} ${SANTA_LOOK} Round soft belly and rounded shoulders, arms relaxed at his sides, warm smile. ${SANTA_RULES}` });

// 묶음 2 · 정면 산타 체형 1~8 × 자세 A·B
for (const [kind, batch, tiers, poses, look, rules, anchor] of [
  ["santa", 2, SANTA_TIERS, SANTA_POSE, SANTA_LOOK, SANTA_RULES, { noseX: 608, feetY: 1540, eyeSpan: 74, eyeSpanTolerance: 3 }],
]) {
  tiers.forEach(([name, build], i) => {
    const tier = i + 1;
    for (const pose of ["a", "b"]) {
      const same = kind === "santa"
        ? "Same Santa as the reference sheet: identical face, beard, hat and suit colors, same head size."
        : "Same reindeer as the reference sheet: identical face, fur colors, brown nose, red harness with gold bells, same head size. Antler tips fully inside the canvas.";
      const proportions = kind === "santa"
        ? `Target sleeve width is about ${SANTA_SLEEVE_WIDTHS[i]} head-widths in the 2D silhouette. Show the shoulder span, chest-to-waist shape and arm thickness in this pose.`
        : `Target individual leg width is about ${REINDEER_LEG_WIDTHS[i]} head-widths. Show the growth stage in the outer contours of the chest and legs as clearly as in the antler span.`;
      const hero = kind === "santa" && tier >= 5
        ? `Prioritize this distinctive body silhouette over the reference's body shape: ${build}. Keep the original Santa costume with room over the torso and arms, and express the shape through its silhouette and seams. No cape, chest emblem, tights, or exposed anatomy. `
        : "";
      const mid = kind === "reindeer" ? REINDEER_MID_GROWTH[tier] : undefined;
      const growth = mid
        ? `${mid.chest} ${mid[pose]} Keep the cheeks and eye spacing close to the original, with only a small increase in standing height, clear warm fur contours and no visible muscle fibers.`
        : "";
      add({ id: `${kind}-t${tier}-${pose}`, batch, title: `${kind === "santa" ? "산타" : "순록"} 체형 ${tier} ${name} · 자세 ${pose.toUpperCase()}`,
        file: `${SOURCE}/${kind}-t${tier}-${pose}.png`, generate: "1024x1536", final: kind === "santa" ? "1216x1664" : "1024x1536",
        references: pose === "b" ? [`${SOURCE}/${kind}-t${tier}-a.png`, `${SOURCE}/${kind}-sheet.png`] : [`${SOURCE}/${kind}-sheet.png`, ...STYLE_REFS.slice(0, 1)],
        anchor: kind === "santa" ? { ...anchor, relaxedHeight: SANTA_HEIGHTS[i], ...(pose === "b" ? { matchA: `${kind}-t${tier}-a` } : {}) } : mid
          ? { ...anchor, nose: [512, 620 - (tier - 4) * 8], eyeSpan: 103, eyeSpanTolerance: 7 } : anchor,
        prompt: `${pose === "b" ? SAME_AS_A(kind) + " " : ""}${hero}${BASE} ${CHARACTER} ${look} ${same} Body build: ${build}. ${proportions} Pose: ${poses[pose](tier)}. ${growth ? growth + " " : ""}${kind === "santa" ? SANTA_GROWTH : `${SILHOUETTE} ${REINDEER_FRAMING}`} ${rules}` });
    }
  });
}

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
