const { chromium } = require('playwright');
const fs = require('fs');
const U = 'http://localhost:3000';
const OUT = process.argv[2];
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
(async () => {
  const b = await chromium.launch();
  const ctx = await b.newContext({ viewport: { width: 1920, height: 1080 }, recordVideo: { dir: OUT + '/raw', size: { width: 1920, height: 1080 } } });
  const page = await ctx.newPage();
  const videoT0 = Date.now();
  await page.request.post(U + '/api/auth/login', { data: { email: 'admin@picklelive.local', password: 'changeme123' } });
  await page.request.post(U + '/api/auth/ref-login', { data: { username: 'referee', password: 'ref12345' } });
  const bundle = await (await page.request.get(U + '/api/public/t/demo-cup')).json();
  const code = (id) => bundle.teams.find((t) => t.id === id)?.code;
  const teamId = (c) => bundle.teams.find((t) => t.code === c).id;
  const live = bundle.ties.flatMap((t) => t.matches).find((m) => m.status === 'LIVE');
  const refPath = (await (await page.request.get(U + '/api/admin/matches/' + live.id)).json()).refPath;
  const token = refPath.split('token=')[1];
  const vipErn = bundle.ties.find((t) => [code(t.teamAId), code(t.teamBId)].sort().join() === 'ERN,VIP');
  const u18 = vipErn.matches[0];
  const r1Path = (await (await page.request.get(U + '/api/admin/matches/' + u18.id)).json()).refPath;
  await page.goto(U + '/sell.html');
  await page.evaluate((m) => window.setSrc(m), {
    'f-ref': refPath,
    'f-tv': '/t/demo-cup/tv?mode=all',
    'f-fan': '/t/demo-cup',
    'f-org': `/admin/t/${bundle.tournament.id}/schedule`,
    'f-r1': r1Path,
    'f-r2': `/ref?t=${bundle.tournament.id}`,
    'f-tv2': `/t/demo-cup/tv?team=${teamId('DNK')}`,
  });
  await sleep(7000);
  // rules phone 2: pick two teams where one is still in another tie -> warning
  const r2 = page.frameLocator('#f-r2');
  await r2.getByTestId('ref-team-a').selectOption({ label: 'Smash Mavericks' }).catch((e) => console.log('r2', e.message));
  await r2.getByTestId('ref-team-b').selectOption({ label: 'Kitchen Kings' }).catch((e) => console.log('r2', e.message));
  const state = async () => (await (await page.request.get(U + '/api/public/matches/' + live.id)).json());
  const safe = (d, pref) => { const s = d.state; return s.gamePoint.includes(pref) && (s.config.scoringType === 'RALLY' || s.servingTeam === pref) ? (pref === 'A' ? 'B' : 'A') : pref; };
  const apiRally = async (pref) => { const d = await state(); await page.request.post(`${U}/api/ref/${live.id}/events`, { headers: { 'x-ref-token': token }, data: { seq: d.match.seq + 1, idempotencyKey: 'sell-' + Math.random().toString(36).slice(2) + Date.now(), event: { type: 'RALLY', payload: { winner: safe(d, pref) } } } }); };
  const ref = page.frameLocator('#f-ref');
  const tap = async (pref) => { const d = await state(); await ref.locator(`[data-testid=rally-${safe(d, pref)}]:visible`).click(); };
  const V = 0.6;
  const startWall = Date.now();
  await page.evaluate(() => window.startAd());
  const at = async (voiceSec, fn) => { const wait = startWall + (voiceSec + V) * 1000 - Date.now(); if (wait > 0) await sleep(wait); await fn().catch((e) => console.log('err', voiceSec, e.message)); };
  await at(11.4, () => tap('A'));
  await at(12.5, () => tap('A'));
  await at(13.7, () => tap('B'));
  await at(14.9, () => tap('B'));
  await at(16.1, () => tap('A'));
  await at(18.3, () => apiRally('A'));
  await at(19.8, () => apiRally('B'));
  await at(21.6, () => apiRally('B'));
  await at(23.6, () => apiRally('A'));
  await at(28.9, async () => { await page.frameLocator('#f-r1').locator('[data-testid^="player-"]').first().fill('a'); });
  await at(44.5 + 1.5, async () => {});
  const offset = (startWall - videoT0) / 1000;
  await page.close();
  const path = await page.video().path();
  await ctx.close(); await b.close();
  fs.writeFileSync(OUT + '/meta.json', JSON.stringify({ path, offset }));
  console.log({ path, offset });
})();
