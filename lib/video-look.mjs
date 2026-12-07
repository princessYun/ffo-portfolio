// Text-derived clothing ideas and external searches, never invented products.
export const candidateSlotNames = Object.freeze({
  tops: '상의', bottoms: '하의', 'one-pieces': '원피스·점프수트', outerwear: '아우터', shoes: '신발',
});

const clothing = [
  { term: '트렌치코트', slot: 'outerwear', pattern: /트렌치\s*코트|\btrench\s*coat\b/u },
  { term: '가디건', slot: 'outerwear', pattern: /(?:니트\s*)?가디건|카디건|\bcardigan\b/u },
  { term: '블레이저', slot: 'outerwear', pattern: /블레이저|\bblazer\b/u },
  { term: '바람막이', slot: 'outerwear', pattern: /바람막이|윈드\s*브레이커|\bwindbreaker\b/u },
  { term: '패딩', slot: 'outerwear', pattern: /패딩|다운\s*(?:재킷|자켓)|\bpuffer(?:\s*jacket)?\b/u },
  { term: '재킷', slot: 'outerwear', pattern: /(?:데님\s*|청)?(?:재킷|자켓)|\bjacket\b/u },
  { term: '코트', slot: 'outerwear', pattern: /(?:울\s*|롱\s*)?코트|\bcoat\b/u },
  { term: '원피스', slot: 'one-pieces', pattern: /(?:(?:니트|롱|미니|맥시)\s*)?원피스|드레스(?!\s*코드)|\bdress(?:es)?\b(?!\s*code)/u },
  { term: '점프수트', slot: 'one-pieces', pattern: /점프\s*(?:수트|슈트)|\bjumpsuit\b/u },
  { term: '후드티', slot: 'tops', pattern: /후드\s*(?:티(?:셔츠)?|맨투맨)|후디|\bhoodie\b|\bhooded\s*sweatshirt\b/u },
  { term: '맨투맨', slot: 'tops', pattern: /맨투맨|스웨트\s*셔츠|\bsweatshirt\b/u },
  { term: '티셔츠', slot: 'tops', pattern: /티\s*셔츠|반팔\s*티|긴팔\s*티|\bt[\s-]?shirts?\b/u },
  { term: '블라우스', slot: 'tops', pattern: /블라우스|\bblouse\b/u },
  { term: '셔츠', slot: 'tops', pattern: /셔츠|\bshirts?\b/u },
  { term: '니트', slot: 'tops', pattern: /니트|스웨터|스웨터|\bsweater\b|\bknit(?:wear)?\b/u },
  { term: '민소매', slot: 'tops', pattern: /민소매|슬리브리스|탱크\s*톱|\btank\s*top\b/u },
  { term: '슬랙스', slot: 'bottoms', pattern: /(?:와이드\s*)?슬랙스|테일러드\s*(?:팬츠|바지)|\bslacks\b|\btailored\s*(?:pants|trousers)\b/u },
  { term: '데님', slot: 'bottoms', pattern: /(?:와이드\s*)?(?:데님(?:\s*(?:팬츠|바지))?|청바지)|\bjeans\b|\bdenim(?:\s*pants)?\b/u },
  { term: '와이드팬츠', slot: 'bottoms', pattern: /와이드\s*(?:팬츠|바지)|\bwide[\s-]*leg\s*(?:pants|trousers)\b/u },
  { term: '면바지', slot: 'bottoms', pattern: /면바지|코튼\s*(?:팬츠|바지)|치노\s*(?:팬츠|바지)?|\bchinos\b/u },
  { term: '스커트', slot: 'bottoms', pattern: /스커트|치마|\bskirts?\b/u },
  { term: '반바지', slot: 'bottoms', pattern: /반바지|쇼츠|\bshorts\b/u },
  { term: '조거팬츠', slot: 'bottoms', pattern: /조거\s*(?:팬츠|바지)?|\bjoggers\b/u },
  { term: '로퍼', slot: 'shoes', pattern: /로퍼|\bloafers?\b/u },
  { term: '스니커즈', slot: 'shoes', pattern: /스니커즈|운동화|\bsneakers?\b/u },
  { term: '부츠', slot: 'shoes', pattern: /부츠|\bboots?\b/u },
  { term: '샌들', slot: 'shoes', pattern: /샌들|\bsandals?\b/u },
  { term: '플랫슈즈', slot: 'shoes', pattern: /플랫\s*(?:슈즈|구두)|발레리나\s*슈즈|\bflats\b/u },
  { term: '구두', slot: 'shoes', pattern: /구두|펌프스|\bpumps\b/u },
];
const byTerm = new Map(clothing.map(item => [item.term, item]));
const styles = ['미니멀', '캐주얼', '단정한', '클래식', '로맨틱', '스트리트'];
const occasionNames = { daily: '일상', date: '데이트', wedding: '결혼식 하객' };
const shops = [
  { name: '무신사', domain: 'musinsa.com' },
  { name: '29CM', domain: '29cm.co.kr' },
  { name: 'W컨셉', domain: 'wconcept.co.kr' },
  { name: '네이버 쇼핑', domain: 'search.shopping.naver.com' },
];

function cleanText(value, maximum) {
  if (typeof value !== 'string') return '';
  return value.slice(0, maximum).normalize('NFKC')
    .replace(/&#(?:x([0-9a-f]{1,6})|(\d{1,7}));/giu, (_, hex, decimal) => {
      const code = Number.parseInt(hex || decimal, hex ? 16 : 10);
      return code > 0 && code <= 0x10ffff ? String.fromCodePoint(code) : ' ';
    })
    .replace(/&(?:amp|quot|apos|lt|gt);/giu, entity => ({ '&amp;': '&', '&quot;': '"', '&apos;': "'", '&lt;': '<', '&gt;': '>' }[entity.toLowerCase()] || ' '))
    .replace(/<[^>]*>/gu, ' ').replace(/[\u0000-\u001f\u007f]/gu, ' ').replace(/\s+/gu, ' ').trim();
}

export function extractVideoTerms(text) {
  const input = cleanText(text, 6000)
    .replace(/#\s*(?:(?:youtube)?shorts\b|쇼츠)/giu, ' ')
    .replace(/\byoutube[\s-]*shorts\b|유튜브\s*쇼츠/giu, ' ');
  const matches = [];
  for (let order = 0; order < clothing.length; order++) {
    const item = clothing[order];
    for (const match of input.matchAll(new RegExp(item.pattern.source, 'giu'))) {
      matches.push({ term: item.term, start: match.index, end: match.index + match[0].length, order });
    }
  }
  // Keep the more specific garment for overlapping words (티셔츠 / 셔츠, 트렌치코트 / 코트).
  matches.sort((a, b) => (b.end - b.start) - (a.end - a.start) || a.start - b.start || a.order - b.order);
  const accepted = [];
  for (const match of matches) {
    if (!accepted.some(existing => match.start < existing.end && match.end > existing.start)) accepted.push(match);
  }
  accepted.sort((a, b) => a.start - b.start || a.order - b.order);
  return [...new Set(accepted.map(match => match.term))].slice(0, 12);
}

function seasonForDate(date) {
  if (typeof date !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(date)) return '';
  const parsed = new Date(`${date}T00:00:00.000Z`);
  if (!Number.isFinite(parsed.getTime()) || parsed.toISOString().slice(0, 10) !== date) return '';
  const month = Number(date.slice(5, 7));
  return month >= 3 && month <= 5 ? '봄' : month >= 6 && month <= 8 ? '여름' : month >= 9 && month <= 11 ? '가을' : '겨울';
}

function defaults({ season, gender, style, occasion }) {
  const formal = occasion === 'wedding' || style === '단정한' || style === '클래식';
  const relaxed = style === '캐주얼' || style === '스트리트';
  return {
    tops: formal ? (gender === 'women' ? '블라우스' : '셔츠')
      : season === '여름' ? (relaxed ? '티셔츠' : '셔츠')
        : relaxed && season !== '겨울' ? '맨투맨' : season === '겨울' || season === '가을' ? '니트' : '셔츠',
    bottoms: formal ? '슬랙스' : season === '여름' ? (relaxed ? '반바지' : '면바지') : '데님',
    'one-pieces': '원피스',
    outerwear: season === '여름' ? null : season === '겨울' ? '코트' : formal ? '블레이저' : relaxed ? '재킷' : '가디건',
    shoes: formal ? (gender === 'women' && style === '로맨틱' ? '구두' : '로퍼')
      : season === '여름' && style === '로맨틱' ? '샌들' : '스니커즈',
  };
}

export function buildVideoLook(video = {}, options = {}) {
  const input = video && typeof video === 'object' ? video : {};
  const settings = options && typeof options === 'object' ? options : {};
  const videoId = typeof input.id === 'string' && /^[A-Za-z0-9_-]{1,100}$/.test(input.id) ? input.id : 'video';
  const title = cleanText(input.title, 240) || '선택한 영상의 코디 후보';
  const terms = Array.isArray(input.outfitTerms)
    ? [...new Set(input.outfitTerms.slice(0, 24).filter(term => typeof term === 'string' && byTerm.has(term)))]
    : extractVideoTerms(title);
  const actual = new Map();
  for (const term of terms) {
    const slot = byTerm.get(term).slot;
    if (!actual.has(slot)) actual.set(slot, term);
  }
  const context = {
    season: seasonForDate(settings.date), gender: settings.gender === 'men' ? 'men' : 'women',
    style: styles.includes(settings.style) ? settings.style : '미니멀',
    occasion: Object.hasOwn(occasionNames, settings.occasion) ? settings.occasion : 'daily',
  };
  const fallback = defaults(context);
  const hasCoreMention = actual.has('tops') || actual.has('bottoms');
  const useDress = actual.has('one-pieces') || (!hasCoreMention && context.gender === 'women'
    && (context.occasion === 'wedding' || context.style === '로맨틱'));
  const slots = useDress ? ['one-pieces'] : ['tops', 'bottoms'];
  if (actual.has('outerwear') || fallback.outerwear) slots.push('outerwear');
  slots.push('shoes');
  const items = slots.slice(0, 4).map(slot => {
    const term = actual.get(slot) || fallback[slot];
    return {
      id: `${videoId}:${slot}`, term, slot, source: actual.has(slot) ? 'video' : 'suggested',
      // Budget is intentionally absent: these are search ideas with no known prices.
      query: [context.season, context.gender === 'men' ? '남성' : '여성', occasionNames[context.occasion], context.style, term].filter(Boolean).join(' ').slice(0, 120),
    };
  });
  return { videoId, title, items };
}

export function shopSearchLinks(query) {
  const input = cleanText(query, 120);
  return shops.map(shop => ({ name: shop.name,
    url: `https://www.google.com/search?q=${encodeURIComponent(`site:${shop.domain}${input ? ` ${input}` : ''}`)}`,
  }));
}
