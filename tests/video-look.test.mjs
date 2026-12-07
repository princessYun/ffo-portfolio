import test from 'node:test';
import assert from 'node:assert/strict';
import { extractVideoTerms, buildVideoLook, candidateSlotNames, shopSearchLinks } from '../lib/video-look.mjs';

test('video Shorts format labels do not become clothing while actual shorts remain recognizable', () => {
  assert.deepEqual(extractVideoTerms('겨울 니트 코디 #shorts YouTube Shorts YouTubeShorts #쇼츠 유튜브 쇼츠'), ['니트']);
  assert.deepEqual(extractVideoTerms('linen shorts와 티셔츠 코디 #shorts'), ['반바지', '티셔츠']);
});

const KNOWN = new Set([
  '니트', '셔츠', '티셔츠', '맨투맨', '후드티', '블라우스',
  '슬랙스', '데님', '와이드팬츠', '면바지', '스커트', '반바지',
  '원피스', '점프수트', '블레이저', '가디건', '코트', '패딩', '재킷', '트렌치코트', '바람막이',
  '로퍼', '스니커즈', '부츠', '샌들', '구두', '플랫슈즈',
]);
const OPTIONS = { date: '2027-04-12', gender: 'women', style: '미니멀', occasion: 'daily', budget: null };
const VIDEO = { id: 'abc123DEF45', title: '니트와 슬랙스 데일리 코디', outfitTerms: ['니트', '슬랙스', '로퍼'] };
const SLOTS = ['tops', 'bottoms', 'one-pieces', 'outerwear', 'shoes'];
const asSet = values => new Set(values);

function validLook(look) {
  assert.equal(look.videoId, VIDEO.id);
  assert.equal(typeof look.title, 'string');
  assert.ok(look.title.length > 0);
  assert.ok(Array.isArray(look.items));
  assert.ok(look.items.length > 0 && look.items.length <= 4);
  assert.equal(new Set(look.items.map(item => item.slot)).size, look.items.length);
  const slots = new Set(look.items.map(item => item.slot));
  assert.ok(slots.has('one-pieces') || (slots.has('tops') && slots.has('bottoms')));
  for (const item of look.items) {
    assert.equal(typeof item.id, 'string');
    assert.ok(item.id.length > 0);
    assert.ok(KNOWN.has(item.term));
    assert.ok(SLOTS.includes(item.slot));
    assert.ok(['video', 'suggested'].includes(item.source));
    assert.equal(typeof item.query, 'string');
    assert.ok(item.query.includes(item.term));
    for (const invented of ['price', 'image', 'photo', 'url', 'productUrl', 'productURL']) assert.equal(item[invented], undefined);
  }
}

test('extracts canonical clothing mentions from combined title and description without duplicates', () => {
  const terms = extractVideoTerms('오늘의 니트 코디\n설명: 슬랙스와 로퍼를 더하고 니트를 입었어요.');
  assert.deepEqual(asSet(terms), asSet(['니트', '슬랙스', '로퍼']));
  assert.equal(terms.length, new Set(terms).size);
});

test('longer clothing names do not produce false shorter overlapping terms', () => {
  const terms = extractVideoTerms('티셔츠와 트렌치코트로 완성하는 스타일');
  assert.ok(terms.includes('티셔츠'));
  assert.ok(terms.includes('트렌치코트'));
  assert.ok(!terms.includes('셔츠'));
  assert.ok(!terms.includes('코트'));
});

test('term extraction ignores unknown clothing and limits distinct canonical mentions to twelve', () => {
  assert.deepEqual(extractVideoTerms('비디오 일기: 장갑과 목도리, 우산을 준비했어요.'), []);
  const terms = extractVideoTerms([...KNOWN].join(' '));
  assert.ok(terms.length > 0 && terms.length <= 12);
  assert.equal(terms.length, new Set(terms).size);
  assert.ok(terms.every(term => KNOWN.has(term)));
});

test('video mentions form the outfit core and retain their source labels', () => {
  const look = buildVideoLook(VIDEO, OPTIONS);
  validLook(look);
  for (const term of VIDEO.outfitTerms) assert.equal(look.items.find(item => item.term === term)?.source, 'video');
  assert.equal(look.items.find(item => item.slot === 'tops')?.term, '니트');
  assert.equal(look.items.find(item => item.slot === 'bottoms')?.term, '슬랙스');
});

test('a partial video mention gets suggested missing core pieces instead of invented video claims', () => {
  const look = buildVideoLook({ ...VIDEO, title: '로퍼 스타일링', outfitTerms: ['로퍼'] }, OPTIONS);
  validLook(look);
  assert.equal(look.items.find(item => item.term === '로퍼')?.source, 'video');
  assert.ok(look.items.filter(item => item.slot !== 'shoes').every(item => item.source === 'suggested'));
});

test('one-piece mentions provide a complete core without duplicate top and bottom pieces', () => {
  const look = buildVideoLook({ ...VIDEO, title: '원피스와 로퍼', outfitTerms: ['원피스', '로퍼'] }, OPTIONS);
  validLook(look);
  assert.equal(look.items.find(item => item.slot === 'one-pieces')?.term, '원피스');
  assert.equal(look.items.find(item => item.slot === 'one-pieces')?.source, 'video');
  assert.ok(!look.items.some(item => item.slot === 'tops' || item.slot === 'bottoms'));
});

test('title extraction supplies video terms when stored outfit terms are absent', () => {
  const look = buildVideoLook({ id: VIDEO.id, title: '셔츠와 데님, 스니커즈 코디' }, OPTIONS);
  validLook(look);
  for (const term of ['셔츠', '데님', '스니커즈']) assert.equal(look.items.find(item => item.term === term)?.source, 'video');
});

test('explicit stored terms take priority over title-only fallback terms', () => {
  const look = buildVideoLook({ ...VIDEO, title: '니트 데일리룩', outfitTerms: ['셔츠', '데님', '스니커즈'] }, OPTIONS);
  validLook(look);
  for (const term of ['셔츠', '데님', '스니커즈']) assert.equal(look.items.find(item => item.term === term)?.source, 'video');
  assert.ok(!look.items.some(item => item.term === '니트'));
});

test('unknown video terms are ignored and a complete suggested outfit remains available', () => {
  const look = buildVideoLook({ ...VIDEO, title: '알 수 없는 상품 소개', outfitTerms: ['장갑', '임의상품', '', '<script>'] }, OPTIONS);
  validLook(look);
  assert.ok(look.items.every(item => item.source === 'suggested'));
});

test('summer defaults avoid heavy winter garments while explicit video mentions remain authoritative', () => {
  const summer = { ...OPTIONS, date: '2027-07-15' };
  const fallback = buildVideoLook({ ...VIDEO, title: '여름 외출', outfitTerms: [] }, summer);
  validLook(fallback);
  assert.ok(fallback.items.every(item => !['니트', '코트', '트렌치코트', '패딩'].includes(item.term)));
  const mentioned = buildVideoLook({ ...VIDEO, title: '코트 소개', outfitTerms: ['코트'] }, summer);
  validLook(mentioned);
  assert.equal(mentioned.items.find(item => item.term === '코트')?.source, 'video');
});

test('male fallback uses a top and bottom core without skirt or dress assumptions', () => {
  for (const occasion of ['daily', 'date', 'wedding']) {
    const look = buildVideoLook({ ...VIDEO, title: '새로운 스타일', outfitTerms: [] }, { ...OPTIONS, gender: 'men', occasion });
    validLook(look);
    assert.ok(look.items.some(item => item.slot === 'tops'));
    assert.ok(look.items.some(item => item.slot === 'bottoms'));
    assert.ok(look.items.every(item => !['원피스', '스커트', '점프수트'].includes(item.term)));
  }
});

test('wedding and daily fallback outfits differ in their clothing choices', () => {
  const empty = { ...VIDEO, title: '스타일링 영상', outfitTerms: [] };
  const daily = buildVideoLook(empty, { ...OPTIONS, occasion: 'daily', style: '캐주얼' });
  const wedding = buildVideoLook(empty, { ...OPTIONS, occasion: 'wedding', style: '캐주얼' });
  validLook(daily);
  validLook(wedding);
  assert.notDeepEqual(asSet(daily.items.map(item => item.term)), asSet(wedding.items.map(item => item.term)));
});

test('item identities stay stable for a video and slot across repeated builds and option changes', () => {
  const first = buildVideoLook(VIDEO, OPTIONS);
  const second = buildVideoLook(VIDEO, { ...OPTIONS, style: '클래식', date: '2027-07-20', budget: 100000 });
  assert.deepEqual(first, buildVideoLook(VIDEO, OPTIONS));
  for (const item of first.items) {
    const sameSlot = second.items.find(candidate => candidate.slot === item.slot);
    if (sameSlot) assert.equal(item.id, sameSlot.id);
  }
  const other = buildVideoLook({ ...VIDEO, id: 'xyz987ABC65' }, OPTIONS);
  assert.ok(other.items.every(item => !first.items.some(original => original.id === item.id)));
});

test('slot names and shopping links cover all five slots and four supported shopping domains', () => {
  for (const slot of SLOTS) assert.ok(typeof candidateSlotNames[slot] === 'string' && candidateSlotNames[slot].length > 0);
  const query = '여성 데님 & 니트 #겨울 + 편안한 룩';
  const links = shopSearchLinks(query);
  assert.equal(links.length, 4);
  const domains = ['musinsa.com', '29cm.co.kr', 'wconcept.co.kr', 'search.shopping.naver.com'];
  for (const domain of domains) {
    const found = links.find(link => {
      const url = new URL(link.url);
      return url.searchParams.get('q')?.includes(`site:${domain}`);
    });
    assert.ok(found, domain);
    assert.ok(typeof found.name === 'string' && found.name.length > 0);
    const url = new URL(found.url);
    assert.equal(url.protocol, 'https:');
    assert.ok(['google.com', 'www.google.com'].includes(url.hostname));
    assert.equal(url.pathname, '/search');
    assert.ok(url.searchParams.get('q').includes(query));
    assert.equal(url.hash, '');
    assert.equal(url.searchParams.size, 1);
  }
});
