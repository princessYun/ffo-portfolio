export const occasionNames = { daily: '일상', date: '데이트', wedding: '결혼식 하객' };
export const categoryNames = { tops: '상의·아우터', bottoms: '하의', 'one-pieces': '원피스·점프수트' };

export function seasonForDate(date) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date || '')) return null;
  const parsed = new Date(`${date}T12:00:00+09:00`);
  if (!Number.isFinite(parsed.getTime()) || new Intl.DateTimeFormat('en-CA', {timeZone:'Asia/Seoul',year:'numeric',month:'2-digit',day:'2-digit'}).format(parsed) !== date) return null;
  const month = Number(date.slice(5,7));
  return month >= 3 && month <= 5 ? '봄' : month >= 6 && month <= 8 ? '여름' : month >= 9 && month <= 11 ? '가을' : '겨울';
}

export function buildSearchQuery({date, occasion='daily',gender='women',style='미니멀'} = {}) {
  return [seasonForDate(date) || '', gender === 'men' ? '남자' : '여자', occasionNames[occasion] || '일상', style.trim().slice(0,40), '코디'].filter(Boolean).join(' ');
}

export function safeProductLink(value) {
  try {
    const url = new URL(value);
    if (url.protocol !== 'https:' || url.username || url.password || !url.hostname.includes('.') || /^(localhost|127\.|0\.|10\.|192\.168\.|169\.254\.|172\.(1[6-9]|2\d|3[01])\.)/i.test(url.hostname) || url.hostname.includes(':')) return null;
    return url.href;
  } catch { return null; }
}

export function summarizeBudget(items, budget) {
  const knownTotal = items.reduce((sum,item) => sum + (Number.isFinite(item.price) && item.price >= 0 ? item.price : 0), 0);
  const unknownCount = items.filter(item => !Number.isFinite(item.price) || item.price < 0).length;
  return {knownTotal, unknownCount, overBudget: Number.isFinite(budget) && knownTotal > budget};
}

export function suggestLook(items, keywords=[], budget=null) {
  const candidates = items.filter(p=>p.category==='one-pieces').map(p=>[p]);
  for (const top of items.filter(p=>p.category==='tops')) for(const bottom of items.filter(p=>p.category==='bottoms')) candidates.push([top,bottom]);
  if (!candidates.length) return [];
  const unique = [...new Set(keywords.filter(v=>typeof v==='string'&&v.trim()).map(v=>v.toLowerCase()))];
  const ranked = candidates.map((look,index)=>{
    const summary=summarizeBudget(look,budget);
    const haystack=look.map(p=>p.title).join(' ').normalize('NFKC').toLowerCase();
    return {look,index,...summary,score:unique.filter(k=>haystack.includes(k)).length};
  });
  const within=ranked.filter(c=>!c.overBudget && !c.unknownCount);
  const pool=within.length?within:ranked.filter(c=>!c.overBudget);
  if(!pool.length) return [];
  pool.sort((a,b)=>a.unknownCount-b.unknownCount || b.score-a.score || a.index-b.index);
  return pool[0].look.map(p=>p.id);
}
