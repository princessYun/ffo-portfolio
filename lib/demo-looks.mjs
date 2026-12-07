import { seasonForDate } from "./planner.mjs";

const items = {
  knit: ["베이지 니트", 39000, "knit", "tops"],
  trousers: ["테이퍼드 슬랙스", 43000, "trousers", "bottoms"],
  dress: ["블랙 원피스", 69000, "dress", "one-pieces"],
  blazer: ["라이트 블레이저", 69000, "womens-blazer", "tops"],
  denim: ["스트레이트 데님", 42000, "denim", "bottoms"],
  loafers: ["클래식 로퍼", 47000, "loafers", "shoes"],
  shirt: ["화이트 셔츠", 37000, "shirt", "tops"],
  jacket: ["다크 테일러드 재킷", 72000, "mens-blazer", "tops"],
  shoes: ["심플 스니커즈", 45000, "shoes", "shoes"],
};

function demoPiece(id) {
  const [name, price, assetName, category] = items[id];
  return { id, name, price, image: "/assets/product-" + assetName + ".svg", category };
}

export const fittingSamplePieces = [demoPiece("knit"), demoPiece("trousers")];

const outfits = [
  ["soft", "차분한 니트 레이어링", "women", ["daily", "date"], ["미니멀", "캐주얼"], ["knit", "trousers", "loafers"], "부드러운 니트와 슬랙스는 실내외 일정 모두에 무난해요."],
  ["black", "블랙 원피스와 로퍼", "women", ["date", "wedding"], ["로맨틱", "단정한"], ["dress", "loafers"], "원피스로 실루엣을 정돈하고 로퍼로 편안하게 마무리해요."],
  ["tonal", "블레이저와 톤온톤 슬랙스", "women", ["date", "wedding"], ["미니멀", "단정한"], ["blazer", "trousers", "loafers"], "비슷한 톤으로 상하의를 맞추고 신발로 대비를 줘요."],
  ["easy", "니트와 데님", "women", ["daily", "date"], ["캐주얼", "스트리트"], ["knit", "denim"], "짧은 외출에 가볍게 입기 좋은 조합이에요."],
  ["dress-trim", "담백한 블랙 원피스", "women", ["date", "wedding"], ["미니멀", "로맨틱"], ["dress"], "예산을 우선해 원피스만 제안해요. 신발은 소장품과 맞춰보세요."],
  ["city", "셔츠와 재킷, 슬랙스", "men", ["date", "wedding"], ["단정한", "미니멀"], ["shirt", "jacket", "trousers"], "셔츠와 재킷으로 격식을 챙기고 슬랙스로 연결해요."],
  ["relax", "니트와 데님, 스니커즈", "men", ["daily", "date"], ["캐주얼", "스트리트"], ["knit", "denim", "shoes"], "걷는 일정이 있는 날 편안하게 입기 좋은 조합이에요."],
  ["smart", "화이트 셔츠와 슬랙스", "men", ["daily", "date", "wedding"], ["미니멀", "단정한", "로맨틱"], ["shirt", "trousers"], "예산을 아끼면서 단정함을 유지하는 조합이에요."],
  ["knit-pair", "니트와 테이퍼드 슬랙스", "men", ["daily", "date"], ["미니멀", "로맨틱"], ["knit", "trousers"], "니트의 질감으로 단정한 조합에 부드러운 느낌을 더해요."],
];

const seasonAdvice = {
  겨울: "야외에서는 갖고 있는 코트를 더해 보세요. 코트 가격은 합계에 포함되지 않아요.",
  봄: "아침저녁 기온 차가 크면 가벼운 겉옷을 더해 보세요.",
  여름: "같은 조합이라도 통기성 좋은 소재를 고르세요.",
  가을: "쌀쌀해지면 얇은 겉옷을 한 겹 더해 보세요.",
};

// 시연 가격은 고정 예시값이다. 예산을 넘는 조합은 점수를 계산하기 전에 제외한다.
export function getDemoLooks({date, occasion, gender, style, budget}) {
  const season = seasonForDate(date);
  if (!season) return [];
  return outfits
    .filter(([, , g, plans, , keys]) => g === gender && plans.includes(occasion) &&
      (!Number.isFinite(budget) || keys.reduce((sum, key) => sum + items[key][1], 0) <= budget))
    .map(([id, title, , , styles, keys, reason]) => {
      const pieces = keys.map(demoPiece);
      // 계절에는 소재·겉옷을, 분위기에는 각 조합의 스타일 태그를 반영한다.
      const layerScore = season === "겨울" && keys.includes("knit") || season === "여름" && keys.includes("shirt") ||
        (season === "가을" || season === "봄") && (keys.includes("blazer") || keys.includes("jacket"));
      return {id, title, reason, seasonAdvice: seasonAdvice[season], pieces,
        total: pieces.reduce((sum, p) => sum + p.price, 0), score: Number(styles.includes(style)) * 4 + Number(layerScore)};
    })
    .sort((a,b) => b.score-a.score || b.pieces.length-a.pieces.length || a.total-b.total)
    .slice(0,3);
}
