// 모양 빚기는 화면을 멈추지 않게 따로 일하는 곳에서 한다.
import { buildSanta } from "./santa.mjs";
import { buildReindeer } from "./reindeer.mjs";
import { buildGarland, buildItem, buildProp, buildRoom } from "./room.mjs";

export function build({ kind, tier, level, who, gold, fine }) {
  if (kind === "santa") return buildSanta(tier, fine);
  if (kind === "reindeer") return buildReindeer(tier, fine);
  if (kind === "item") return buildItem(level, who, fine);
  if (kind === "prop") return buildProp(level, tier);
  if (kind === "garland") return buildGarland(gold);
  return buildRoom(gold);
}
if (typeof WorkerGlobalScope !== "undefined" && self instanceof WorkerGlobalScope) {
  self.onmessage = ({ data: { id, job } }) => {
    try { const made = build(job); self.postMessage({ id, made }, [made.data, made.index.buffer]); } catch (error) { self.postMessage({ id, error: String(error?.stack ?? error) }); }
  };
}
