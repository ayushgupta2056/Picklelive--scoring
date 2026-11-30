// Records the open-tournament ad: node docs/open-ad-source/rec.cjs <out-dir>  (needs ADMIN_*/REF_* env and the open-demo seed)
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
  await page.request.post(U + '/api/auth/login', { data: { email: process.env.ADMIN_EMAIL, password: process.env.ADMIN_PASSWORD } });
  await page.request.post(U + '/api/auth/ref-login', { data: { username: process.env.REF_USERNAME, password: process.env.REF_PASSWORD } });
  const bundle = await (await page.request.get(U + '/api/public/t/open-demo')).json();
  const cat = (code) => bundle.categories.find((c) => c.code === code).id;
  const ms = bundle.ties.map((t) => t.matches[0]);
  const osLive = ms.find((m) => m.status === 'LIVE' && m.categoryId === cat('OS'));
  const xdLive = ms.find((m) => m.status === 'LIVE' && m.categoryId === cat('XD'));
  const tid = bundle.tournament.id;
  await page.goto(U + '/sell-open.html');
  await page.evaluate((m) => window.setSrc(m), {
    'f-entries': `/admin/t/${tid}/entries`,
    'f-draws': '/t/open-demo/brackets',
    'f-con': `/ref?t=${tid}`,
    'f-score': `/ref/${osLive.id}`,
    'f-tv': '/t/open-demo/tv?mode=all',
    'f-fan1': '/t/open-demo',
    'f-fan2': `/t/open-demo/match/${xdLive.id}`,
    'f-fan3': '/t/open-demo/standings',
    'f-rule': `/ref?t=${tid}`,
  });
  await sleep(8000);
  const fr = (id) => page.frameLocator('#' + id);
  const log = (w) => (e) => console.log(w, e.message.split('\n')[0]);
  const T = (m) => console.log(((Date.now() - videoT0) / 1000).toFixed(1), m);
  T('frames loaded');
  // draws laptop: show the women's doubles bracket (byes + semis)
  await page.evaluate(() => document.getElementById('f-draws').contentDocument.querySelectorAll('h2').forEach((h) => { if (/Women/.test(h.textContent)) h.scrollIntoView({ block: 'start' }); })).catch(log('draws'));
  T('draws scrolled');
  // rules phone: court 4 → MD → a match whose player is still on court elsewhere
  const rule = fr('f-rule');
  await rule.getByTestId('ref-court-Court-4').dispatchEvent('click').catch(log('rule'));
  await rule.getByTestId('ref-cat-MD').dispatchEvent('click').catch(log('rule'));
  await rule.getByTestId('ref-open-match').first().dispatchEvent('click').catch(log('rule'));
  await page.evaluate(() => { const d = document.getElementById('f-rule').contentDocument; d.scrollingElement.scrollTop = 470; }).catch(log('rule-scroll'));
  T('rules set');
  // entries laptop: Mixed Doubles tab
  await fr('f-entries').getByRole('tab', { name: /Mixed Doubles/ }).dispatchEvent('click').catch(log('entries'));

  T('entries tab');
  const state = async (id) => (await (await page.request.get(U + '/api/public/matches/' + id)).json());
  const safe = (d, pref) => { const s = d.state; return s.gamePoint.includes(pref) && (s.config.scoringType === 'RALLY' || s.servingTeam === pref) ? (pref === 'A' ? 'B' : 'A') : pref; };
  const apiRally = async (id, pref) => { const d = await state(id); await page.request.post(`${U}/api/ref/${id}/events`, { data: { seq: d.match.seq + 1, idempotencyKey: 'ad-' + Math.random().toString(36).slice(2) + Date.now(), event: { type: 'RALLY', payload: { winner: safe(d, pref) } } } }); };
  const tap = async (pref) => { const d = await state(osLive.id); await fr('f-score').locator(`[data-testid=rally-${safe(d, pref)}]:visible`).click(); };
  const V = 0.6;
  const startWall = Date.now();
  await page.evaluate(() => window.startAd());
  page.setDefaultTimeout(4000);
  const at = async (sec, fn) => { T('at ' + sec); const wait = startWall + (sec + V) * 1000 - Date.now(); if (wait > 0) await sleep(wait); await fn().catch(log('t' + sec)); };
  const E = fr('f-entries');
  await at(12.0, () => E.getByTestId('add-entry').click());
  await at(12.6, () => E.getByTestId('player-entry-0').pressSequentially('ish', { delay: 90 }));
  await at(13.3, () => E.getByRole('option', { name: /Ishaan Kapoor/ }).click());
  await at(13.7, () => E.getByTestId('player-entry-1').pressSequentially('adi', { delay: 90 }));
  await at(14.4, () => E.getByRole('option', { name: /Aditi Sharma/ }).click());
  await at(15.6, () => E.getByTestId('save-entry').click());
  const C = fr('f-con');
  await at(20.9, () => C.getByTestId('ref-court-Court-5').click());
  await at(21.9, () => C.getByTestId('ref-cat-OS').click());
  await at(22.9, () => C.getByTestId('ref-open-match').first().click());
  await at(24.4, () => tap('A'));
  await at(25.1, () => tap('B'));
  await at(25.8, () => tap('A'));
  await at(26.5, () => tap('A'));
  await at(28.0, () => apiRally(xdLive.id, 'A'));
  await at(29.2, () => apiRally(osLive.id, 'B'));
  await at(30.8, () => apiRally(xdLive.id, 'A'));
  await at(32.0, () => apiRally(xdLive.id, 'B'));
  await at(33.2, () => apiRally(xdLive.id, 'A'));
  await at(45.8, async () => {});
  T('timeline done');
  const offset = (startWall - videoT0) / 1000;
  await page.close();
  const path = await page.video().path();
  await ctx.close(); await b.close();
  fs.writeFileSync(OUT + '/meta.json', JSON.stringify({ path, offset }));
  console.log({ path, offset });
})();
