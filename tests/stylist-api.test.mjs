import test from 'node:test';
import assert from 'node:assert/strict';
import { createStylistHandlers } from '../lib/stylist-server.mjs';

const ORIGIN = 'https://scene.test';
const NOW = Date.parse('2026-11-24T03:00:00.000Z');
const PNG = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aPaUAAAAASUVORK5CYII=';
const JPEG = 'data:image/jpeg;base64,/9j/4AAQSkZJRgABAQEASABIAAD/2Q==';
const VIDEO_ID = 'abc123DEF45';
const snippet = {
  title: '겨울 니트와 데님 코디', channelTitle: '스타일 채널',
  publishedAt: '2026-11-20T03:00:00Z',
  thumbnails: { medium: { url: `https://i.ytimg.com/vi/${VIDEO_ID}/mqdefault.jpg` } },
};
const youtubePayload = { date: '2027-01-15', occasion: 'daily', gender: 'women', style: '차분한 니트' };
const tryonPayload = { consent: true, personImage: PNG, garmentImage: JPEG, category: 'tops' };

function request(path, body, extra = {}) {
  return new Request(`${ORIGIN}${path}`, {
    method: body === undefined ? 'GET' : 'POST',
    headers: { origin: ORIGIN, ...(body === undefined ? {} : { 'content-type': 'application/json' }), ...extra.headers },
    ...(body === undefined ? {} : { body: typeof body === 'string' ? body : JSON.stringify(body) }),
    ...extra,
  });
}
const json = (value, status = 200) => new Response(JSON.stringify(value), { status, headers: { 'content-type': 'application/json' } });
function setup(options = {}) {
  let user = { id: 'user-a' };
  let clock = NOW;
  let serial = 0;
  const calls = [];
  const fakeFetch = options.fetchImpl || (async () => { throw new Error('Unexpected network request'); });
  const handlers = createStylistHandlers({
    getUser: async () => user,
    env: options.env || {},
    fetchImpl: async (...args) => { calls.push(args); return fakeFetch(...args); },
    now: () => clock,
    randomId: () => `random-${++serial}`,
    ...(options.timeoutMs === undefined ? {} : { timeoutMs: options.timeoutMs }),
  });
  return { handlers, calls, setUser: value => { user = value; }, advance: ms => { clock += ms; } };
}
function youtubeFetch(url) {
  if (String(url).includes('/youtube/v3/search')) return json({ items: [{ id: { videoId: VIDEO_ID }, snippet }] });
  if (String(url).includes('/youtube/v3/videos')) return json({ items: [{ id: VIDEO_ID, snippet, statistics: { viewCount: '12345' } }] });
  throw new Error('Unexpected upstream URL');
}

test('all integration handlers reject anonymous users before making upstream requests', async () => {
  const ctx = setup({ env: { YOUTUBE_API_KEY: 'yt-secret', FASHN_API_KEY: 'fit-secret', FASHN_API_ENABLED: 'true' } });
  ctx.setUser(null);
  for (const [method, req] of [
    ['integrations', request('/api/integrations')],
    ['youtube', request('/api/youtube', youtubePayload)],
    ['tryon', request('/api/tryon', tryonPayload)],
    ['tryon', request('/api/tryon?id=job-1&token=other')],
  ]) assert.equal((await ctx.handlers[method](req)).status, 401);
  assert.equal(ctx.calls.length, 0);
});

test('integration availability only reveals configured flags', async () => {
  const ctx = setup({ env: { YOUTUBE_API_KEY: 'yt-secret' } });
  const response = await ctx.handlers.integrations(request('/api/integrations'));
  assert.equal(response.status, 200);
  assert.deepEqual(await response.json(), { youtube: true, tryon: false, weather: false, shopping: false });
  assert.equal(ctx.calls.length, 0);
});

test('FASHN requires both its key and explicit enabled flag', async () => {
  for (const env of [
    { FASHN_API_KEY: 'fit-secret' },
    { FASHN_API_KEY: 'fit-secret', FASHN_API_ENABLED: 'false' },
    { FASHN_API_ENABLED: 'true' },
  ]) {
    const ctx = setup({ env });
    const flags = await (await ctx.handlers.integrations(request('/api/integrations'))).json();
    assert.equal(flags.tryon, false);
    const response = await ctx.handlers.tryon(request('/api/tryon', tryonPayload));
    assert.equal(response.status, 503);
    assert.equal((await response.json()).code, 'NOT_CONFIGURED');
    assert.equal(ctx.calls.length, 0);
  }
  const enabled = setup({ env: { FASHN_API_KEY: 'fit-secret', FASHN_API_ENABLED: 'true' } });
  assert.equal((await (await enabled.handlers.integrations(request('/api/integrations'))).json()).tryon, true);
});

test('missing keys return explicit configuration failures without calling upstream', async () => {
  const ctx = setup();
  for (const [method, body] of [['youtube', youtubePayload], ['tryon', tryonPayload]]) {
    const response = await ctx.handlers[method](request(`/api/${method}`, body));
    assert.equal(response.status, 503);
    assert.equal((await response.json()).code, 'NOT_CONFIGURED');
  }
  assert.equal(ctx.calls.length, 0);
});

test('cross-origin writes are rejected without spending upstream quota', async () => {
  const ctx = setup({ env: { YOUTUBE_API_KEY: 'yt-secret', FASHN_API_KEY: 'fit-secret', FASHN_API_ENABLED: 'true' } });
  for (const [method, body] of [['youtube', youtubePayload], ['tryon', tryonPayload]]) {
    const response = await ctx.handlers[method](request(`/api/${method}`, body, { headers: { origin: 'https://attacker.test', 'content-type': 'application/json' } }));
    assert.equal(response.status, 403);
  }
  assert.equal(ctx.calls.length, 0);
});

test('YouTube validates dates, enums, style length, and JSON before upstream work', async () => {
  const ctx = setup({ env: { YOUTUBE_API_KEY: 'yt-secret' } });
  for (const payload of [
    '{bad json',
    { ...youtubePayload, date: '2027-02-30' },
    { ...youtubePayload, date: '01/15/2027' },
    { ...youtubePayload, occasion: 'office' },
    { ...youtubePayload, gender: 'other' },
    { ...youtubePayload, style: 'a'.repeat(2001) },
  ]) assert.equal((await ctx.handlers.youtube(request('/api/youtube', payload))).status, 400);
  assert.equal(ctx.calls.length, 0);
});

test('YouTube uses future outing season but past 180-day upload window and bounded Korean search', async () => {
  const ctx = setup({ env: { YOUTUBE_API_KEY: 'yt-secret' }, fetchImpl: youtubeFetch });
  const response = await ctx.handlers.youtube(request('/api/youtube', youtubePayload));
  assert.equal(response.status, 200);
  assert.equal(ctx.calls.length, 2);
  const search = new URL(String(ctx.calls[0][0]));
  assert.equal(search.searchParams.get('part'), 'snippet');
  assert.equal(search.searchParams.get('type'), 'video');
  assert.equal(search.searchParams.get('regionCode'), 'KR');
  assert.equal(search.searchParams.get('relevanceLanguage'), 'ko');
  assert.equal(search.searchParams.get('maxResults'), '6');
  assert.equal(search.searchParams.get('safeSearch'), 'strict');
  assert.equal(Date.parse(search.searchParams.get('publishedAfter')), NOW - 180 * 24 * 60 * 60 * 1000);
  assert.match(search.searchParams.get('q'), /겨울/u);
  const details = new URL(String(ctx.calls[1][0]));
  assert.match(details.searchParams.get('part'), /statistics/u);
  assert.equal(details.searchParams.get('id'), VIDEO_ID);
  const body = await response.json();
  assert.equal(body.videos.length, 1);
  assert.equal(body.videos[0].id, VIDEO_ID);
  assert.equal(body.videos[0].viewCount, 12345);
  assert.equal(body.videos[0].url, `https://www.youtube.com/watch?v=${VIDEO_ID}`);
  assert.ok(body.videos[0].outfitTerms.includes('니트'));
  assert.ok(body.videos[0].outfitTerms.includes('데님'));
  assert.ok(body.keywords.includes('니트'));
  assert.ok(body.keywords.includes('데님'));
  assert.equal(typeof body.fetchedAt, 'string');
  assert.ok(!JSON.stringify(body).includes('yt-secret'));
});

test('YouTube returns outfit terms for each matching video from its full title and description only', async () => {
  const secondId = 'ZYX987wvu65';
  const firstDescription = '슬랙스와 로퍼를 함께 매치했습니다. private-first-description';
  const secondDescription = '셔츠와 데님으로 조합했습니다. private-second-description';
  const ctx = setup({ env: { YOUTUBE_API_KEY: 'yt-secret' }, fetchImpl: async url => {
    if (String(url).includes('/youtube/v3/search')) return json({ items: [
      { id: { videoId: VIDEO_ID }, snippet: { ...snippet, title: '검색 니트 룩', description: '스니커즈 검색 요약' } },
      { id: { videoId: secondId }, snippet: { ...snippet, title: '검색 블레이저 룩', description: '원피스 검색 요약' } },
    ] });
    // YouTube need not return details in the same order as the search results.
    return json({ items: [
      { id: secondId, snippet: { ...snippet, title: '블레이저 코디', description: secondDescription } },
      { id: VIDEO_ID, snippet: { ...snippet, title: '겨울 니트 코디', description: firstDescription } },
    ] });
  } });
  const response = await ctx.handlers.youtube(request('/api/youtube', youtubePayload));
  assert.equal(response.status, 200);
  const body = await response.json();
  assert.equal(body.videos[0].id, VIDEO_ID);
  assert.equal(body.videos[0].title, '겨울 니트 코디');
  assert.deepEqual(new Set(body.videos[0].outfitTerms), new Set(['니트', '슬랙스', '로퍼']));
  assert.deepEqual(new Set(body.videos[1].outfitTerms), new Set(['블레이저', '셔츠', '데님']));
  assert.deepEqual(body.keywords, ['니트', '블레이저'], 'Aggregate keywords must remain title-only');
  const serialized = JSON.stringify(body);
  for (const value of [firstDescription, secondDescription, 'private-first-description', 'private-second-description']) {
    assert.ok(!serialized.includes(value), 'Raw descriptions must never enter the API response');
  }
  for (const video of body.videos) assert.equal(Object.hasOwn(video, 'description'), false);
  assert.equal(ctx.calls.length, 2);
});

test('YouTube bounds each description before extracting clothing terms', async () => {
  const description = '니트' + ' '.repeat(4998) + '로퍼';
  const title = '계절 스타일 가이드';
  const ctx = setup({ env: { YOUTUBE_API_KEY: 'yt-secret' }, fetchImpl: async url => {
    const record = { ...snippet, title, description };
    return String(url).includes('/youtube/v3/search')
      ? json({ items: [{ id: { videoId: VIDEO_ID }, snippet: record }] })
      : json({ items: [{ id: VIDEO_ID, snippet: record }] });
  } });
  const response = await ctx.handlers.youtube(request('/api/youtube', youtubePayload));
  assert.equal(response.status, 200);
  const body = await response.json();
  assert.deepEqual(body.videos[0].outfitTerms, ['니트']);
  assert.deepEqual(body.keywords, []);
  assert.equal(Object.hasOwn(body.videos[0], 'description'), false);
});

test('YouTube treats malformed or missing descriptions as empty without carrying search-summary terms into full details', async () => {
  for (const description of [undefined, null, 123, ['셔츠'], { caption: '로퍼' }]) {
    const ctx = setup({ env: { YOUTUBE_API_KEY: 'yt-secret' }, fetchImpl: async url => {
      const record = { ...snippet, title: '계절 스타일 가이드' };
      return String(url).includes('/youtube/v3/search')
        ? json({ items: [{ id: { videoId: VIDEO_ID }, snippet: { ...record, description: '니트' } }] })
        : json({ items: [{ id: VIDEO_ID, snippet: { ...record, description } }] });
    } });
    const response = await ctx.handlers.youtube(request('/api/youtube', youtubePayload));
    assert.equal(response.status, 200);
    const body = await response.json();
    assert.deepEqual(body.videos[0].outfitTerms, []);
    assert.equal(Object.hasOwn(body.videos[0], 'description'), false);
  }
});

test('YouTube keeps per-video search terms usable when supplementary full details fail', async () => {
  const ctx = setup({ env: { YOUTUBE_API_KEY: 'yt-secret' }, fetchImpl: async url => {
    return String(url).includes('/youtube/v3/search')
      ? json({ items: [{ id: { videoId: VIDEO_ID }, snippet: { ...snippet, title: '코디 영감', description: '니트와 데님' } }] })
      : json({ error: { message: 'private-provider-detail yt-secret' } }, 503);
  } });
  const response = await ctx.handlers.youtube(request('/api/youtube', youtubePayload));
  assert.equal(response.status, 200);
  const body = await response.json();
  assert.deepEqual(new Set(body.videos[0].outfitTerms), new Set(['니트', '데님']));
  assert.deepEqual(body.keywords, []);
  for (const value of ['yt-secret', 'private-provider-detail', '니트와 데님']) assert.ok(!JSON.stringify(body).includes(value));
  assert.equal(ctx.calls.length, 2);
});

test('YouTube coalesces equivalent concurrent requests and serves six-hour cache', async () => {
  let release;
  const gate = new Promise(resolve => { release = resolve; });
  const ctx = setup({ env: { YOUTUBE_API_KEY: 'yt-secret' }, fetchImpl: async url => { await gate; return youtubeFetch(url); } });
  const first = ctx.handlers.youtube(request('/api/youtube', youtubePayload));
  const second = ctx.handlers.youtube(request('/api/youtube', youtubePayload));
  release();
  assert.equal((await first).status, 200);
  assert.equal((await second).status, 200);
  assert.equal(ctx.calls.length, 2);
  ctx.advance(5 * 60 * 60 * 1000);
  assert.equal((await ctx.handlers.youtube(request('/api/youtube', youtubePayload))).status, 200);
  assert.equal(ctx.calls.length, 2);
  ctx.advance(2 * 60 * 60 * 1000);
  assert.equal((await ctx.handlers.youtube(request('/api/youtube', youtubePayload))).status, 200);
  assert.equal(ctx.calls.length, 4);
});

test('YouTube limits requests per user while allowing another authenticated user', async () => {
  const ctx = setup({ env: { YOUTUBE_API_KEY: 'yt-secret' }, fetchImpl: youtubeFetch });
  for (let index = 0; index < 12; index++) assert.equal((await ctx.handlers.youtube(request('/api/youtube', youtubePayload))).status, 200);
  assert.equal((await ctx.handlers.youtube(request('/api/youtube', youtubePayload))).status, 429);
  ctx.setUser({ id: 'user-b' });
  assert.equal((await ctx.handlers.youtube(request('/api/youtube', youtubePayload))).status, 200);
  assert.equal(ctx.calls.length, 2);
});

test('YouTube normalizes upstream failures and does not leak secret/error payloads', async () => {
  for (const upstream of [
    async () => json({ error: { message: 'private-provider-error yt-secret' } }, 403),
    async () => { throw new Error('network-private-detail yt-secret'); },
    async () => json({ items: 'wrong-shape' }),
  ]) {
    const ctx = setup({ env: { YOUTUBE_API_KEY: 'yt-secret' }, fetchImpl: upstream });
    const response = await ctx.handlers.youtube(request('/api/youtube', youtubePayload));
    assert.ok([502, 504].includes(response.status));
    const body = await response.text();
    assert.ok(!body.includes('yt-secret'));
    assert.ok(!body.includes('private-provider-error'));
    assert.ok(!body.includes('network-private-detail'));
  }
});

test('try-on enforces consent, categories, image formats/signatures, and decoded image limits', async () => {
  const ctx = setup({ env: { FASHN_API_KEY: 'fit-secret', FASHN_API_ENABLED: 'true' } });
  const tooLarge = `data:image/png;base64,${Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), Buffer.alloc(4 * 1024 * 1024)]).toString('base64')}`;
  for (const payload of [
    { ...tryonPayload, consent: false },
    { ...tryonPayload, category: 'shoes' },
    { ...tryonPayload, personImage: 'https://attacker.test/person.jpg' },
    { ...tryonPayload, personImage: 'data:image/png;base64,aGVsbG8=' },
    { ...tryonPayload, garmentImage: 'data:image/svg+xml;base64,PHN2Zz4=' },
    { ...tryonPayload, garmentImage: tooLarge },
  ]) assert.ok([400, 413].includes((await ctx.handlers.tryon(request('/api/tryon', payload))).status));
  assert.equal(ctx.calls.length, 0);
});

test('try-on rejects total body over 12MB before parsing', async () => {
  const ctx = setup({ env: { FASHN_API_KEY: 'fit-secret', FASHN_API_ENABLED: 'true' } });
  const response = await ctx.handlers.tryon(request('/api/tryon', JSON.stringify(tryonPayload), {
    headers: { origin: ORIGIN, 'content-type': 'application/json', 'content-length': String(12 * 1024 * 1024 + 1) },
  }));
  assert.equal(response.status, 413);
  assert.equal(ctx.calls.length, 0);
});

test('try-on sends the exact paid job body once and returns no photos or upstream secrets', async () => {
  const ctx = setup({ env: { FASHN_API_KEY: 'fit-secret', FASHN_API_ENABLED: 'true' }, fetchImpl: async () => json({ id: 'job-1', error: null }) });
  const response = await ctx.handlers.tryon(request('/api/tryon', tryonPayload));
  assert.ok([200, 202].includes(response.status));
  assert.equal(ctx.calls.length, 1);
  const [url, init] = ctx.calls[0];
  assert.equal(String(url), 'https://api.fashn.ai/v1/run');
  assert.equal(init.method, 'POST');
  assert.equal(new Headers(init.headers).get('authorization'), 'Bearer fit-secret');
  assert.deepEqual(JSON.parse(init.body), {
    model_name: 'tryon-v1.6',
    inputs: { model_image: PNG, garment_image: JPEG, category: 'tops', mode: 'balanced', num_samples: 1, output_format: 'jpeg', return_base64: true },
  });
  const body = await response.json();
  assert.equal(body.id, 'job-1');
  assert.equal(typeof body.token, 'string');
  assert.ok(body.token.length > 0);
  assert.ok(!JSON.stringify(body).includes('fit-secret'));
  assert.ok(!JSON.stringify(body).includes('base64'));
});

test('try-on poll enforces job owner and token before accessing upstream', async () => {
  const ctx = setup({ env: { FASHN_API_KEY: 'fit-secret', FASHN_API_ENABLED: 'true' }, fetchImpl: async url => String(url).endsWith('/run') ? json({ id: 'job-1' }) : json({ id: 'job-1', status: 'processing' }) });
  const start = await (await ctx.handlers.tryon(request('/api/tryon', tryonPayload))).json();
  ctx.setUser({ id: 'user-b' });
  assert.ok([403, 404].includes((await ctx.handlers.tryon(request(`/api/tryon?id=${start.id}&token=${start.token}`))).status));
  ctx.setUser({ id: 'user-a' });
  assert.ok([403, 404].includes((await ctx.handlers.tryon(request(`/api/tryon?id=${start.id}&token=wrong`))).status));
  assert.equal(ctx.calls.length, 1);
  const ownPoll = await ctx.handlers.tryon(request(`/api/tryon?id=${start.id}&token=${start.token}`));
  assert.equal(ownPoll.status, 200);
  assert.equal((await ownPoll.json()).status, 'processing');
  assert.equal(String(ctx.calls.at(-1)[0]), 'https://api.fashn.ai/v1/status/job-1');
});

test('try-on completion accepts base64 image but never passes through unsupported external output URLs', async () => {
  for (const [output, succeeds] of [[JPEG, true], ['https://unexpected.test/output.jpg', false]]) {
    const ctx = setup({ env: { FASHN_API_KEY: 'fit-secret', FASHN_API_ENABLED: 'true' }, fetchImpl: async url => String(url).endsWith('/run') ? json({ id: 'job-1' }) : json({ id: 'job-1', status: 'completed', output: [output] }) });
    const start = await (await ctx.handlers.tryon(request('/api/tryon', tryonPayload))).json();
    const response = await ctx.handlers.tryon(request(`/api/tryon?id=${start.id}&token=${start.token}`));
    const result = await response.json();
    if (succeeds) {
      assert.equal(response.status, 200);
      assert.equal(result.status, 'completed');
      assert.equal(result.image, JPEG);
    } else {
      assert.ok(response.status >= 400 || result.status === 'failed');
      assert.ok(!JSON.stringify(result).includes('https://unexpected.test'));
    }
  }
});

test('a valid signed try-on token survives handler state loss but expires without starting a replacement job', async () => {
  const env = { FASHN_API_KEY: 'fit-secret', FASHN_API_ENABLED: 'true' };
  const ctx = setup({ env, fetchImpl: async () => json({ id: 'job-1' }) });
  const start = await (await ctx.handlers.tryon(request('/api/tryon', tryonPayload))).json();
  const recovered = setup({ env, fetchImpl: async () => json({ id: 'job-1', status: 'processing' }) });
  const poll = () => request(`/api/tryon?id=${start.id}&token=${encodeURIComponent(start.token)}`);
  const ongoing = await recovered.handlers.tryon(poll());
  assert.equal(ongoing.status, 200);
  assert.equal((await ongoing.json()).status, 'processing');
  assert.equal(recovered.calls.length, 1);
  assert.equal(String(recovered.calls[0][0]), 'https://api.fashn.ai/v1/status/job-1');
  recovered.advance(31 * 60 * 1000);
  const expired = await recovered.handlers.tryon(poll());
  assert.equal(expired.status, 410);
  assert.equal(recovered.calls.length, 1);
  assert.equal(ctx.calls.length, 1);
});

test('signed try-on tokens reject tampering, another user, another job, and a changed key', async () => {
  const env = { FASHN_API_KEY: 'fit-secret', FASHN_API_ENABLED: 'true' };
  const owner = setup({ env, fetchImpl: async () => json({ id: 'job-1' }) });
  const start = await (await owner.handlers.tryon(request('/api/tryon', tryonPayload))).json();
  const changed = Math.floor(start.token.length / 2);
  const tampered = start.token.slice(0, changed) + (start.token[changed] === 'a' ? 'b' : 'a') + start.token.slice(changed + 1);
  const restored = setup({ env });
  for (const [id, token] of [['job-1', tampered], ['job-2', start.token], ['unknown-job', 'invalid-token']]) {
    const result = await restored.handlers.tryon(request(`/api/tryon?id=${id}&token=${encodeURIComponent(token)}`));
    assert.equal(result.status, 404);
  }
  restored.setUser({ id: 'user-b' });
  assert.equal((await restored.handlers.tryon(request(`/api/tryon?id=job-1&token=${encodeURIComponent(start.token)}`))).status, 404);
  assert.equal(restored.calls.length, 0);
  const rotated = setup({ env: { FASHN_API_KEY: 'changed-key', FASHN_API_ENABLED: 'true' } });
  const rejected = await rotated.handlers.tryon(request(`/api/tryon?id=job-1&token=${encodeURIComponent(start.token)}`));
  assert.equal(rejected.status, 404);
  assert.equal(rotated.calls.length, 0);
});

test('try-on polling rejects tokens longer than 512 characters before fetching', async () => {
  const ctx = setup({ env: { FASHN_API_KEY: 'fit-secret', FASHN_API_ENABLED: 'true' } });
  const response = await ctx.handlers.tryon(request(`/api/tryon?id=job-1&token=${'a'.repeat(513)}`));
  assert.equal(response.status, 400);
  assert.equal(ctx.calls.length, 0);
});

test('failed paid job start is not automatically retried or leaked', async () => {
  const ctx = setup({ env: { FASHN_API_KEY: 'fit-secret', FASHN_API_ENABLED: 'true' }, fetchImpl: async () => json({ error: { message: 'sensitive fit-secret' } }, 500) });
  const response = await ctx.handlers.tryon(request('/api/tryon', tryonPayload));
  assert.ok([502, 504].includes(response.status));
  assert.equal(ctx.calls.length, 1);
  const body = await response.text();
  assert.ok(!body.includes('fit-secret'));
  assert.ok(!body.includes('sensitive'));
});

test('paid try-on starts are limited per user and do not retry excess jobs', async () => {
  let job = 0;
  const ctx = setup({ env: { FASHN_API_KEY: 'fit-secret', FASHN_API_ENABLED: 'true' }, fetchImpl: async url => {
    if (String(url).endsWith('/run')) return json({ id: `job-${++job}` });
    return json({ id: String(url).split('/').at(-1), status: 'completed', output: [JPEG] });
  } });
  for (let index = 0; index < 5; index++) {
    const response = await ctx.handlers.tryon(request('/api/tryon', tryonPayload));
    assert.ok([200, 202].includes(response.status));
    const start = await response.json();
    const complete = await ctx.handlers.tryon(request(`/api/tryon?id=${start.id}&token=${start.token}`));
    assert.equal((await complete.json()).status, 'completed');
  }
  assert.equal((await ctx.handlers.tryon(request('/api/tryon', tryonPayload))).status, 429);
  assert.equal(ctx.calls.filter(([url]) => String(url).endsWith('/run')).length, 5);
});

test('an active try-on job blocks another paid start for the same user', async () => {
  const ctx = setup({ env: { FASHN_API_KEY: 'fit-secret', FASHN_API_ENABLED: 'true' }, fetchImpl: async () => json({ id: 'job-1' }) });
  assert.ok([200, 202].includes((await ctx.handlers.tryon(request('/api/tryon', tryonPayload))).status));
  const duplicate = await ctx.handlers.tryon(request('/api/tryon', tryonPayload));
  assert.equal(duplicate.status, 409);
  assert.equal(ctx.calls.length, 1);
});

test('upstream timeouts abort once and return safe 504 failures', async () => {
  for (const [method, payload, env] of [
    ['youtube', youtubePayload, { YOUTUBE_API_KEY: 'yt-secret' }],
    ['tryon', tryonPayload, { FASHN_API_KEY: 'fit-secret', FASHN_API_ENABLED: 'true' }],
  ]) {
    let aborted = false;
    const ctx = setup({ env, timeoutMs: 5, fetchImpl: async (_url, { signal }) => new Promise((_resolve, reject) => {
      const abort = () => { aborted = true; reject(new DOMException('private-upstream-timeout yt-secret fit-secret', 'AbortError')); };
      if (signal.aborted) abort();
      else signal.addEventListener('abort', abort, { once: true });
    }) });
    const response = await ctx.handlers[method](request(`/api/${method}`, payload));
    assert.equal(response.status, 504);
    assert.equal(aborted, true);
    assert.equal(ctx.calls.length, 1);
    const body = await response.text();
    for (const sensitive of ['yt-secret', 'fit-secret', 'private-upstream-timeout', PNG, JPEG]) assert.ok(!body.includes(sensitive));
  }
});

test('malformed paid job identifiers fail safely without returning a token or retrying', async () => {
  for (const upstream of [{ error: null }, { id: 123, error: null }]) {
    const ctx = setup({ env: { FASHN_API_KEY: 'fit-secret', FASHN_API_ENABLED: 'true' }, fetchImpl: async () => json(upstream) });
    const response = await ctx.handlers.tryon(request('/api/tryon', tryonPayload));
    assert.equal(response.status, 502);
    assert.equal(ctx.calls.length, 1);
    const body = await response.json();
    assert.equal(body.token, undefined);
    assert.equal(body.image, undefined);
    assert.equal(body.id, undefined);
    const serialized = JSON.stringify(body);
    for (const sensitive of ['fit-secret', PNG, JPEG]) assert.ok(!serialized.includes(sensitive));
  }
});
