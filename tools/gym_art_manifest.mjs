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
const REINDEER_LOOK = "A friendly young reindeer, warm brown fur, cream chest and muzzle, an ordinary brown nose (never red), red harness strap with a row of small gold bells around the neck, bright round eyes.";
const REINDEER_RULES = "Strength is shown by body silhouette and fur volume only, no visible muscles or veins. Round, friendly storybook style, not a realistic deer, not resembling any famous reindeer character.";
const REINDEER_FRAMING = "Keep the same face size, eye spacing, and muzzle scale at all growth stages. Show the complete antlers, ears, and hooves with clear margins. Changes in the chest width, leg thickness, and antler spread show growth; preserve the recognizable face.";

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
  ["아기 순록", "small body, thin long wobbly legs, tiny antler buds about 0.6 head-widths, shy round eyes"],
  ["꼬마 순록", "two-tined antlers about 1.0 head-width, exactly like the reference sheet, bright smile"],
  ["씩씩 순록", "sturdier legs, chest out, three-tined antlers about 1.4 head-widths, brave eyes"],
  ["튼튼 순록", "thick neck and broad chest, four-tined antlers about 1.8 head-widths, confident snort"],
  ["힘센 순록", "bulging shoulders and thighs, antlers about 2.3 head-widths, sly grin"],
  ["질주 순록", "cartoon exaggeration begins, fluffy mane-like chest fur blowing, antlers as wide as the body about 2.8 head-widths, proud"],
  ["하늘 순록", "tree-like antlers about 3.4 head-widths and a sturdy chest with visibly thick lower legs, faint starlight dust on the hooves, hearty snort"],
  ["전설의 별빛 순록", "maximum size, widest chest and thickest legs, broad branching antlers about 4.0 head-widths with a tiny star glow at each tip, winking"],
];
const SANTA_SLEEVE_WIDTHS = [0.35, 0.42, 0.50, 0.60, 0.72, 0.85, 1.00, 1.10];
const REINDEER_LEG_WIDTHS = [0.20, 0.24, 0.28, 0.33, 0.39, 0.45, 0.52, 0.58];
const SILHOUETTE = "At a 300-pixel in-game height, the body build must read from the solid dark silhouette alone. Preserve the reference head width and head-to-feet scale; keep the whole character inside the frame as the body spreads sideways. Make the requested body proportions clear through the outer contours.";
const REINDEER_MID_GROWTH = {
  4: {
    chest: "Lifted chest and clearly rounded shoulders at the foreleg roots. Keep the hips and forelegs in a natural, fairly close stance.",
    a: "Show all four feet, with the hind feet peeking out beyond the front pair.",
    b: "Lift both front feet low and keep the hind legs fairly vertical and close together.",
  },
  5: {
    chest: "Noticeably rounded rear thighs that taper to slimmer hocks, with a lifted chest and a moderate waist.",
    a: "Place the rear pair a little farther apart to show the thighs and both rear hocks outside the straight forelegs.",
    b: "Tuck both front feet below the chest. Set the rear feet moderately wide and flex the hind knees enough to show the outer thighs.",
  },
  6: {
    chest: "A broad, compact pulling build, with strongly rounded chest, shoulder and hindquarter contours and thick thighs over firm hooves.",
    a: "Lift the chest and spread the hind feet a little farther to support the body, with four visible grounded hooves.",
    b: "Raise both forelegs higher and brace on broader, slightly flexed hind legs, chest lifted and visible between the forelegs.",
  },
};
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
  a: () => "standing straight toward the viewer, chest centered over the legs, four distinct grounded hooves, one back hoof visible just outside each front leg",
  b: tier => tier <= 2 ? "a playful little hop from a centered front view with both front hooves slightly raised, hind hooves close to the baseline and a cute surprised face" : "rearing proudly in a centered front view with both bent forelegs visible and both hind hooves planted on the baseline",
};

const items = [];
const add = item => items.push(item);

// 묶음 1 · 설정화
add({ id: "santa-sheet", batch: 1, title: "설정화 · 정면 산타(체형 2, 자세 A)", file: `${SOURCE}/santa-sheet.png`,
  generate: "1024x1536", final: "1024x1536", references: STYLE_REFS,
  prompt: `${BASE} ${CHARACTER} ${SANTA_LOOK} Round soft belly and rounded shoulders, arms relaxed at his sides, warm smile. ${SANTA_RULES}` });
add({ id: "reindeer-sheet", batch: 1, title: "설정화 · 정면 순록(체형 2, 자세 A)", file: `${SOURCE}/reindeer-sheet.png`,
  generate: "1024x1536", final: "1024x1536", references: STYLE_REFS,
  prompt: `${BASE} ${CHARACTER} ${REINDEER_LOOK} Standing on four legs facing the viewer, small two-tined antlers, cheerful smile. ${REINDEER_RULES}` });

// 묶음 2·3 · 정면 산타와 순록 체형 1~8 × 자세 A·B
for (const [kind, batch, tiers, poses, look, rules, anchor] of [
  ["santa", 2, SANTA_TIERS, SANTA_POSE, SANTA_LOOK, SANTA_RULES, { noseX: 608, feetY: 1540, eyeSpan: 74, eyeSpanTolerance: 3 }],
  ["reindeer", 3, REINDEER_TIERS, REINDEER_POSE, REINDEER_LOOK, REINDEER_RULES, { nose: [512, 620], feetY: 1440 }],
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
        references: [`${SOURCE}/${kind}-sheet.png`, ...STYLE_REFS.slice(0, 1)],
        anchor: kind === "santa" ? { ...anchor, relaxedHeight: SANTA_HEIGHTS[i] } : mid
          ? { ...anchor, nose: [512, 620 - (tier - 4) * 8], eyeSpan: 103, eyeSpanTolerance: 7 } : anchor,
        prompt: `${hero}${BASE} ${CHARACTER} ${look} ${same} Body build: ${build}. ${proportions} Pose: ${poses[pose](tier)}. ${growth ? growth + " " : ""}${kind === "santa" ? SANTA_GROWTH : `${SILHOUETTE} ${REINDEER_FRAMING}`} ${rules}` });
    }
  });
}

// 묶음 4 · 썰매 뒷모습(순록 체형 2는 지금 그림을 쓴다)
for (const tier of [1, 3, 4, 5, 6, 7, 8]) {
  add({ id: `sleigh-r${tier}`, batch: 4, title: `썰매 뒷모습 · 순록 체형 ${tier} ${REINDEER_TIERS[tier - 1][0]}`,
    file: `${SOURCE}/sleigh-r${tier}.png`, generate: "1024x1024", final: "620x620",
    references: ["assets/art/sleigh.webp", `${SOURCE}/reindeer-t${tier}-a.png`],
    report: ["썰매 바닥 가운데 기준점(지금 그림의 x 50%, y 92%) 620×620 좌표", "썰매 위치 기준점(지금 그림의 위쪽 69%) 높이"],
    prompt: `${BASE} Game sprite matching the first reference image in composition and style: seen from behind, Santa (back view, red hat and suit, the same as the reference) sits in a red and gold sleigh with a burlap gift sack tied with a red bow and a few wrapped presents; two reindeer seen from behind fly ahead at the top, red reins running from the reindeer to the sleigh. Redraw the whole scene; do not copy any part of the reference. The two reindeer have the body and antlers of this stage: ${REINDEER_TIERS[tier - 1][1]}. Brown noses, red harness with gold bells. If the antlers need room, place the sleigh a little lower. Antler tips fully visible.` });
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
  batches: { 1: "캐릭터 설정화", 2: "정면 산타", 3: "정면 순록", 4: "썰매 뒷모습", 5: "방과 기구" },
  count: items.length,
  items,
};
mkdirSync("planning/gym", { recursive: true });
writeFileSync("planning/gym/art-manifest.json", `${JSON.stringify(manifest, null, 2)}\n`);
console.log(`planning/gym/art-manifest.json: ${items.length}장`, Object.entries(manifest.batches).map(([b, n]) => `${b} ${n} ${items.filter(i => i.batch === Number(b)).length}`).join(" · "));
