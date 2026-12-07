// Server-only, dependency-injected handlers. Never persist images or credentials.
import { extractVideoTerms } from './video-look.mjs';

const MB = 1024 * 1024;
const DAY = 86400000;
const CACHE_TTL = 6 * 60 * 60 * 1000;
const JOB_TTL = 30 * 60 * 1000;
const VIDEO_ID = /^[A-Za-z0-9_-]{11}$/;
const JOB_ID = /^[A-Za-z0-9_-]{1,160}$/;
const KEYWORDS = [
  ['니트', /니트|스웨터/u], ['셔츠', /셔츠/u], ['슬랙스', /슬랙스|테일러드\s*팬츠/u],
  ['데님', /데님|청바지/u], ['스니커즈', /스니커즈|운동화/u], ['로퍼', /로퍼/u],
  ['원피스', /원피스|드레스/u], ['블레이저', /블레이저/u],
];

class ApiError extends Error {
  constructor(status, code, message) { super(message); this.status = status; this.code = code; }
}
const json = (value, status = 200, extraHeaders = {}) => Response.json(value, {
  status, headers: { 'Cache-Control': 'private, no-store', 'X-Content-Type-Options': 'nosniff', 'Referrer-Policy': 'no-referrer', ...extraHeaders },
});
const fail = (status, code, message) => { throw new ApiError(status, code, message); };
const object = value => value !== null && typeof value === 'object' && !Array.isArray(value);
const text = (value, limit) => typeof value === 'string' && value.length > 0 && value.length <= limit;
const utf8 = new TextEncoder();
const base64url = bytes => btoa(String.fromCharCode(...new Uint8Array(bytes))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '');
const unbase64url = value => Uint8Array.from(atob(value.replace(/-/g, '+').replace(/_/g, '/') + '='.repeat((4 - value.length % 4) % 4)), character => character.charCodeAt(0));

async function tokenSigningKey(secret) {
  const derived = await crypto.subtle.digest('SHA-256', utf8.encode(`scene-photo-fitting-token:v1\0${secret}`));
  return crypto.subtle.importKey('raw', derived, { name: 'HMAC', hash: 'SHA-256' }, false, ['sign', 'verify']);
}
async function ownerHash(userId) {
  return base64url(await crypto.subtle.digest('SHA-256', utf8.encode(`scene-photo-fitting-owner:v1\0${userId}`)));
}
async function issueJobToken(jobId, userId, expires, secret) {
  const body = base64url(utf8.encode(JSON.stringify({ jobId, userId: await ownerHash(userId), expires })));
  const signature = await crypto.subtle.sign('HMAC', await tokenSigningKey(secret), utf8.encode(`v1.${body}`));
  return `v1.${body}.${base64url(signature)}`;
}
async function verifyJobToken(token, jobId, userId, secret, stamp) {
  try {
    if (!text(token, 512)) throw new Error('invalid');
    const match = /^v1\.([A-Za-z0-9_-]+)\.([A-Za-z0-9_-]{43})$/.exec(token);
    if (!match) throw new Error('invalid');
    const signature = unbase64url(match[2]);
    if (base64url(signature) !== match[2]) throw new Error('invalid');
    if (!await crypto.subtle.verify('HMAC', await tokenSigningKey(secret), signature, utf8.encode(`v1.${match[1]}`))) throw new Error('invalid');
    const payload = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(unbase64url(match[1])));
    if (!object(payload) || Object.keys(payload).length !== 3 || payload.jobId !== jobId
      || payload.userId !== await ownerHash(userId) || !Number.isSafeInteger(payload.expires)) throw new Error('invalid');
    if (payload.expires <= stamp) fail(410, 'JOB_EXPIRED', '사진 피팅 조회 시간이 만료됐습니다. 결과를 다시 조회할 수 없습니다.');
    return payload;
  } catch (error) {
    if (error instanceof ApiError) throw error;
    fail(404, 'JOB_NOT_FOUND', '사진 피팅 작업을 찾을 수 없습니다.');
  }
}

function sameOrigin(request) {
  const origin = request.headers.get('Origin');
  if (origin ? origin !== new URL(request.url).origin : request.headers.get('Sec-Fetch-Site') !== 'same-origin') {
    fail(403, 'ORIGIN_REJECTED', '현재 사이트에서 다시 요청해 주세요.');
  }
}

async function readJsonBounded(request, maximum) {
  if (!/^application\/json(?:\s*;|$)/i.test(request.headers.get('Content-Type') || '')) {
    fail(415, 'INVALID_CONTENT_TYPE', 'JSON 형식으로 요청해 주세요.');
  }
  const declared = Number(request.headers.get('Content-Length'));
  if (Number.isFinite(declared) && declared > maximum) fail(413, 'PAYLOAD_TOO_LARGE', '요청 파일의 용량이 너무 큽니다.');
  if (!request.body) fail(400, 'INVALID_PAYLOAD', '요청 내용을 확인해 주세요.');
  const reader = request.body.getReader();
  const chunks = [];
  let length = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      length += value.byteLength;
      if (length > maximum) {
        await reader.cancel();
        fail(413, 'PAYLOAD_TOO_LARGE', '요청 파일의 용량이 너무 큽니다.');
      }
      chunks.push(value);
    }
  } finally { reader.releaseLock(); }
  const bytes = new Uint8Array(length);
  let offset = 0;
  for (const chunk of chunks) { bytes.set(chunk, offset); offset += chunk.byteLength; }
  try { return JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(bytes)); }
  catch { fail(400, 'INVALID_JSON', '요청 형식을 확인해 주세요.'); }
}

export function validateImageDataUri(value, maximum = 4 * MB) {
  if (typeof value !== 'string' || value.length > Math.ceil(maximum / 3) * 4 + 40) return false;
  const match = /^data:image\/(jpeg|png);base64,([A-Za-z0-9+/]+={0,2})$/.exec(value);
  if (!match || match[2].length % 4 !== 0) return false;
  const encoded = match[2];
  const padding = encoded.endsWith('==') ? 2 : encoded.endsWith('=') ? 1 : 0;
  const length = encoded.length / 4 * 3 - padding;
  if (length < (match[1] === 'png' ? 8 : 3) || length > maximum) return false;
  try {
    const head = atob(encoded.slice(0, 12));
    const bytes = Array.from(head, character => character.charCodeAt(0));
    return match[1] === 'jpeg'
      ? bytes[0] === 255 && bytes[1] === 216 && bytes[2] === 255
      : [137, 80, 78, 71, 13, 10, 26, 10].every((byte, index) => bytes[index] === byte);
  } catch { return false; }
}

export function buildYoutubeQuery(payload) {
  const month = Number(payload.date.slice(5, 7));
  const season = month >= 3 && month <= 5 ? '봄' : month >= 6 && month <= 8 ? '여름' : month >= 9 && month <= 11 ? '가을' : '겨울';
  const occasion = { daily: '데일리룩', date: '데이트룩', wedding: '결혼식 하객룩' }[payload.occasion];
  const normalizedStyle = payload.style.normalize('NFKC');
  const style = /미니멀/u.test(normalizedStyle) ? '미니멀' : /클래식|단정/u.test(normalizedStyle) ? '클래식' : /스트리트/u.test(normalizedStyle) ? '스트리트' : /캐주얼|편안/u.test(normalizedStyle) ? '캐주얼' : /로맨틱/u.test(normalizedStyle) ? '로맨틱' : '';
  return [season, payload.gender === 'men' ? '남성' : '여성', occasion, style, '패션 코디'].filter(Boolean).join(' ');
}

function validateYoutubePayload(payload) {
  if (!object(payload) || Object.keys(payload).some(key => !['date', 'occasion', 'gender', 'style'].includes(key))
    || !/^\d{4}-\d{2}-\d{2}$/.test(payload.date || '')
    || !['daily', 'date', 'wedding'].includes(payload.occasion)
    || !['women', 'men'].includes(payload.gender)
    || typeof payload.style !== 'string' || payload.style.length > 100) {
    fail(400, 'INVALID_PAYLOAD', '외출 날짜, 상황과 스타일을 확인해 주세요.');
  }
  const parsed = new Date(`${payload.date}T00:00:00.000Z`);
  if (!Number.isFinite(parsed.getTime()) || parsed.toISOString().slice(0, 10) !== payload.date) {
    fail(400, 'INVALID_DATE', '올바른 날짜를 선택해 주세요.');
  }
  return payload;
}

function cleanSnippet(id, snippet) {
  if (typeof id !== 'string' || !VIDEO_ID.test(id) || !object(snippet) || !text(snippet.title, 300) || !text(snippet.channelTitle, 200)
    || !text(snippet.publishedAt, 40) || !Number.isFinite(Date.parse(snippet.publishedAt))) return null;
  // Construct thumbnail and watch URLs from a validated ID, never from upstream URLs.
  // Keep provider descriptions server-side; expose only bounded canonical terms per video.
  const description = typeof snippet.description === 'string' ? snippet.description.slice(0, 5000) : '';
  return { id, title: snippet.title, channelTitle: snippet.channelTitle, publishedAt: snippet.publishedAt,
    outfitTerms: extractVideoTerms(`${snippet.title}\n${description}`),
    thumbnail: `https://i.ytimg.com/vi/${id}/hqdefault.jpg`, url: `https://www.youtube.com/watch?v=${id}` };
}

export function extractYoutubeKeywords(videos) {
  const titles = videos.map(video => String(video.title).normalize('NFKC').replace(/티셔츠|드레스코드/gu, '')).join('\n');
  return KEYWORDS.filter(([, pattern]) => pattern.test(titles)).map(([keyword]) => keyword);
}

export function createStylistHandlers({ getUser = async () => null, env = {}, fetchImpl = globalThis.fetch,
  now = Date.now, timeoutMs = 15000 } = {}) {
  const youtubeCache = new Map();
  const youtubePending = new Map();
  const rates = new Map();
  // Best-effort per-isolate hints only; ownership is verified by a stateless HMAC token.
  // Rate limits and duplicate suppression are not global across Worker isolates.
  const jobs = new Map();
  const startingUsers = new Set();
  const pollPending = new Map();
  let imageRequests = 0;
  const secrets = () => typeof env === 'function' ? env() : env;

  function prune() {
    const stamp = now();
    for (const [key, entry] of rates) if (entry.expires <= stamp) rates.delete(key);
    for (const [key, entry] of youtubeCache) if (entry.expires <= stamp) youtubeCache.delete(key);
    for (const [key, entry] of jobs) if (entry.expires <= stamp) jobs.delete(key);
  }
  function rate(userId, action, count, windowMs) {
    prune();
    const key = `${action}:${userId}`;
    let entry = rates.get(key);
    if (!entry) {
      if (rates.size >= 2000) fail(503, 'BUSY', '요청이 많습니다. 잠시 후 다시 시도해 주세요.');
      entry = { count: 0, expires: now() + windowMs }; rates.set(key, entry);
    }
    entry.count++;
    if (entry.count > count) fail(429, 'RATE_LIMITED', '요청이 너무 잦습니다. 잠시 후 다시 시도해 주세요.');
  }
  async function user(request) {
    const identity = await getUser(request);
    const id = identity?.id || identity?.userId;
    if (!text(id, 250)) fail(401, 'AUTH_REQUIRED', 'ChatGPT로 로그인해 주세요.');
    return id;
  }
  async function upstream(url, init = {}, responseLimit = MB) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    try {
      // Workers supports manual/follow only. Keep redirects unfollowed so secrets
      // and image payloads cannot be forwarded to a different upstream URL.
      const response = await fetchImpl(url, { ...init, signal: controller.signal, redirect: 'manual' });
      if (!response.ok) fail(response.status === 429 ? 429 : 502, 'UPSTREAM_FAILED', '외부 서비스 요청을 완료하지 못했습니다. 잠시 후 확인해 주세요.');
      const reader = response.body?.getReader();
      if (!reader) fail(502, 'UPSTREAM_INVALID', '외부 서비스의 응답을 확인할 수 없습니다.');
      const chunks = []; let length = 0;
      try {
        while (true) {
          const { done, value } = await reader.read(); if (done) break;
          length += value.byteLength;
          if (length > responseLimit) { await reader.cancel(); fail(502, 'UPSTREAM_INVALID', '외부 서비스 응답의 용량이 너무 큽니다.'); }
          chunks.push(value);
        }
      } finally { reader.releaseLock(); }
      const bytes = new Uint8Array(length); let offset = 0;
      for (const chunk of chunks) { bytes.set(chunk, offset); offset += chunk.byteLength; }
      try { return JSON.parse(new TextDecoder().decode(bytes)); }
      catch { fail(502, 'UPSTREAM_INVALID', '외부 서비스의 응답 형식을 확인할 수 없습니다.'); }
    } catch (error) {
      if (error instanceof ApiError) throw error;
      if (controller.signal.aborted) fail(504, 'UPSTREAM_TIMEOUT', '외부 서비스 응답 시간이 지났습니다.');
      fail(502, 'UPSTREAM_FAILED', '외부 서비스에 연결하지 못했습니다.');
    } finally { clearTimeout(timer); }
  }
  const wrap = handler => async request => {
    try { return await handler(request); }
    catch (error) {
      if (error instanceof ApiError) return json({ code: error.code, message: error.message }, error.status,
        error.status === 429 ? { 'Retry-After': '60' } : {});
      return json({ code: 'INTERNAL_ERROR', message: '요청을 처리하지 못했습니다. 잠시 후 다시 확인해 주세요.' }, 500);
    }
  };

  const integrations = wrap(async request => {
    await user(request);
    const configured = secrets();
    return json({ youtube: Boolean(configured.YOUTUBE_API_KEY), tryon: Boolean(configured.FASHN_API_KEY) && configured.FASHN_API_ENABLED === 'true', weather: false, shopping: false });
  });

  async function searchYoutube(query, key) {
    const searchUrl = new URL('https://www.googleapis.com/youtube/v3/search');
    for (const [name, value] of Object.entries({ part: 'snippet', type: 'video', regionCode: 'KR', relevanceLanguage: 'ko',
      maxResults: '6', safeSearch: 'strict', publishedAfter: new Date(now() - 180 * DAY).toISOString(), q: query, key })) searchUrl.searchParams.set(name, value);
    const result = await upstream(searchUrl.toString());
    if (!object(result) || !Array.isArray(result.items) || result.items.length > 50) fail(502, 'UPSTREAM_INVALID', '영상 검색 결과의 형식을 확인할 수 없습니다.');
    const seen = new Set();
    const videos = result.items.map(item => cleanSnippet(item?.id?.videoId, item?.snippet)).filter(video => {
      if (!video || seen.has(video.id)) return false; seen.add(video.id); return true;
    }).slice(0, 6);
    if (result.items.length && !videos.length) fail(502, 'UPSTREAM_INVALID', '유효한 영상 검색 결과가 없습니다.');
    if (videos.length) {
      const detailsUrl = new URL('https://www.googleapis.com/youtube/v3/videos');
      detailsUrl.searchParams.set('part', 'snippet,statistics'); detailsUrl.searchParams.set('id', videos.map(video => video.id).join(',')); detailsUrl.searchParams.set('key', key);
      // Full metadata and statistics are supplementary: validated search results remain usable on failure.
      try {
        const details = await upstream(detailsUrl.toString());
        if (object(details) && Array.isArray(details.items) && details.items.length <= 50) {
          const byId = new Map(details.items.filter(item => typeof item?.id === 'string' && VIDEO_ID.test(item.id)).map(item => [item.id, item]));
          for (let index = 0; index < videos.length; index++) {
            const detail = byId.get(videos[index].id);
            if (!detail) continue;
            const updated = cleanSnippet(detail.id, detail.snippet);
            if (updated) videos[index] = updated;
            const views = detail.statistics?.viewCount;
            if (typeof views === 'string' && /^\d{1,16}$/.test(views) && Number.isSafeInteger(Number(views))) videos[index].viewCount = Number(views);
          }
        }
      } catch { /* Never expose provider diagnostics or credentials. */ }
    }
    return { query, fetchedAt: new Date(now()).toISOString(), videos, keywords: extractYoutubeKeywords(videos) };
  }

  const youtube = wrap(async request => {
    const userId = await user(request); sameOrigin(request);
    const key = secrets().YOUTUBE_API_KEY;
    if (!key) fail(503, 'NOT_CONFIGURED', 'YouTube API 키를 연결하면 영상 키워드를 반영할 수 있습니다.');
    const payload = validateYoutubePayload(await readJsonBounded(request, 4096));
    rate(userId, 'youtube', 12, 60000);
    const query = buildYoutubeQuery(payload);
    const cached = youtubeCache.get(query);
    if (cached && cached.expires > now()) return json(cached.value);
    let pending = youtubePending.get(query);
    if (!pending) {
      if (youtubePending.size >= 20) fail(503, 'BUSY', '영상 검색 요청이 많습니다. 잠시 후 다시 시도해 주세요.');
      pending = searchYoutube(query, key).then(value => {
        if (youtubeCache.size >= 100) youtubeCache.delete(youtubeCache.keys().next().value);
        youtubeCache.set(query, { value, expires: now() + CACHE_TTL }); return value;
      }).finally(() => youtubePending.delete(query));
      youtubePending.set(query, pending);
    }
    return json(await pending);
  });

  const tryon = wrap(async request => {
    const userId = await user(request);
    if (request.method === 'POST') {
      sameOrigin(request);
      const configured = secrets();
      const key = configured.FASHN_API_KEY;
      if (!key || configured.FASHN_API_ENABLED !== 'true') fail(503, 'NOT_CONFIGURED', '유료 사진 피팅은 API 키와 별도 사용 설정을 연결해야 사용할 수 있습니다.');
      if (imageRequests >= 2) fail(503, 'BUSY', '사진을 처리하고 있습니다. 잠시 후 다시 시도해 주세요.');
      imageRequests++;
      try {
      const payload = await readJsonBounded(request, 12 * MB);
      if (!object(payload) || Object.keys(payload).some(name => !['personImage', 'garmentImage', 'category', 'consent'].includes(name))
        || payload.consent !== true || !['tops', 'bottoms', 'one-pieces'].includes(payload.category)
        || !validateImageDataUri(payload.personImage) || !validateImageDataUri(payload.garmentImage)) {
        fail(400, 'INVALID_PAYLOAD', '전송 동의와 각 4MB 이하의 JPEG 또는 PNG 사진 두 장을 확인해 주세요.');
      }
      rate(userId, 'tryon-start', 5, 60 * 60 * 1000);
      prune();
      if (startingUsers.has(userId) || [...jobs.values()].some(job => job.owner === userId && !job.terminal)) {
        fail(409, 'JOB_ACTIVE', '이미 진행 중인 사진 피팅이 있습니다. 현재 결과를 먼저 확인해 주세요.');
      }
      if (jobs.size >= 100 || startingUsers.size >= 10) fail(503, 'BUSY', '사진 피팅 요청이 많습니다. 잠시 후 다시 시도해 주세요.');
      startingUsers.add(userId);
      try {
        // Deliberately send once: retrying a billed POST could create another paid job.
        const result = await upstream('https://api.fashn.ai/v1/run', { method: 'POST', headers: {
          Authorization: `Bearer ${key}`, 'Content-Type': 'application/json',
        }, body: JSON.stringify({ model_name: 'tryon-v1.6', inputs: {
          model_image: payload.personImage, garment_image: payload.garmentImage, category: payload.category,
          mode: 'balanced', num_samples: 1, output_format: 'jpeg', return_base64: true,
        } }) });
        if (!object(result) || typeof result.id !== 'string' || !JOB_ID.test(result.id) || result.error) fail(502, 'UPSTREAM_INVALID', '사진 피팅 작업을 확인하지 못했습니다. 자동으로 다시 실행하지 않습니다.');
        const expires = now() + JOB_TTL;
        const token = await issueJobToken(result.id, userId, expires, key);
        jobs.set(result.id, { owner: userId, expires, terminal: false });
        return json({ id: result.id, token }, 202);
      } catch (error) {
        if (error instanceof ApiError && error.status === 504) fail(504, 'START_UNCONFIRMED', '접수 응답 시간이 지났습니다. 작업이 접수됐을 수 있어 자동으로 재시도하지 않습니다.');
        throw error;
      } finally { startingUsers.delete(userId); }
      } finally { imageRequests--; }
    }
    if (request.method !== 'GET') fail(405, 'METHOD_NOT_ALLOWED', '지원하지 않는 요청입니다.');
    rate(userId, 'tryon-poll', 120, 60000);
    const url = new URL(request.url); const id = url.searchParams.get('id'); const token = url.searchParams.get('token');
    if (!JOB_ID.test(id || '') || !text(token, 512)) fail(400, 'INVALID_JOB', '사진 피팅 작업 정보를 확인해 주세요.');
    const configured = secrets(); const key = configured.FASHN_API_KEY;
    if (!key || configured.FASHN_API_ENABLED !== 'true') fail(503, 'NOT_CONFIGURED', '사진 피팅 연결과 사용 설정을 확인해 주세요.');
    await verifyJobToken(token, id, userId, key, now());
    const job = jobs.get(id); // Optional local terminal hint; absence never invalidates a signed job.
    let pending = pollPending.get(id);
    if (!pending) {
      if (pollPending.size >= 2) fail(503, 'BUSY', '사진 피팅 결과를 확인하고 있습니다. 잠시 후 다시 조회해 주세요.');
      pending = (async () => {
        const result = await upstream(`https://api.fashn.ai/v1/status/${encodeURIComponent(id)}`, { headers: { Authorization: `Bearer ${key}` } }, 12 * MB);
        if (!object(result) || result.id !== id || !['starting', 'in_queue', 'processing', 'completed', 'failed'].includes(result.status)) fail(502, 'UPSTREAM_INVALID', '사진 피팅 상태 응답을 확인할 수 없습니다.');
        if (result.status === 'failed') { if (job) job.terminal = true; return { status: 'failed', message: '사진 피팅에 실패했습니다. 사진의 구도와 의류 종류를 확인해 주세요.' }; }
        if (result.status === 'completed') {
          if (!Array.isArray(result.output) || result.output.length !== 1 || !validateImageDataUri(result.output[0], 8 * MB)) {
            if (job) job.terminal = true;
            return { status: 'failed', message: '결과 이미지가 만료됐거나 지원하지 않는 형식입니다.' };
          }
          if (job) job.terminal = true;
          return { status: 'completed', image: result.output[0] };
        }
        return { status: result.status };
      })().finally(() => pollPending.delete(id));
      pollPending.set(id, pending);
    }
    return json(await pending);
  });

  return { integrations, youtube, tryon };
}
