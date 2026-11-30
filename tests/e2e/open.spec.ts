/** OPEN tournaments: players/pairs enter categories, draws per category, referee picks court → category → match. */
import { test, expect, devices, type Page } from "@playwright/test";

const ADMIN_EMAIL = process.env.ADMIN_EMAIL ?? "admin@picklelive.local";
const ADMIN_PASSWORD = process.env.ADMIN_PASSWORD ?? "changeme123";

async function rally(ref: Page, side: "A" | "B", times: number) {
  for (let i = 0; i < times; i++) {
    await ref.locator(`[data-testid=rally-${side}]:visible`).click();
    const confirm = ref.getByTestId("confirm-end");
    if (await confirm.isVisible().catch(() => false)) await confirm.click();
  }
}

test("open tournament: entries → knockout draw → referee by court & category → live everywhere", async ({ page, browser }) => {
  const slug = `e2e-open-${Date.now().toString(36)}`;
  // ---------- admin creates an OPEN tournament ----------
  await page.goto("/admin");
  await page.fill("input[type=email]", ADMIN_EMAIL);
  await page.fill("input[type=password]", ADMIN_PASSWORD);
  await page.click("button[type=submit]");
  await page.getByRole("button", { name: "New tournament" }).click();
  await page.getByTestId("mode-OPEN").click();
  await page.getByLabel("Name", { exact: true }).fill("E2E Open");
  await page.getByLabel("URL slug").fill(slug);
  await page.getByLabel("Age cutoff date").fill("2026-01-01");
  await page.getByRole("button", { name: "Create" }).click();
  await expect(page.getByRole("heading", { name: "Dashboard" })).toBeVisible();
  const tid = page.url().split("/admin/t/")[1].split("/")[0];
  // open mode: Entries instead of Teams / Tie formats
  await expect(page.getByRole("navigation", { name: "Admin" }).getByRole("link", { name: "Entries" })).toBeVisible();
  await expect(page.getByRole("navigation", { name: "Admin" }).getByRole("link", { name: "Teams" })).toHaveCount(0);

  const api = page.request;
  const names = ["Oscar Open", "Peter Pickle", "Quinn Quick", "Ravi Rally"];
  const players: string[] = [];
  for (const name of names) players.push((await (await api.post(`/api/admin/tournaments/${tid}/players`, { data: { name, gender: "MALE", dob: "1995-05-05" } })).json()).id);
  const cats = (await (await api.get(`/api/admin/tournaments/${tid}`)).json()).categories as { id: string; code: string }[];
  const os = cats.find((c) => c.code === "OS")!;
  const md = cats.find((c) => c.code === "MD")!;

  // one entry through the UI (type-to-search), the rest through the API
  await page.goto(`/admin/t/${tid}/entries`); // fresh data after the API calls above
  await page.getByRole("tab", { name: /Open Singles/ }).click();
  await page.getByTestId("add-entry").click();
  await page.getByTestId("player-entry-0").fill("osc");
  await page.getByRole("option", { name: /Oscar Open/ }).click();
  await page.getByTestId("save-entry").click();
  await expect(page.getByTestId("entry-row")).toHaveCount(1);
  for (const id of players.slice(1)) expect((await api.post(`/api/admin/tournaments/${tid}/entries`, { data: { categoryId: os.id, playerIds: [id] } })).status()).toBe(201);
  // same player twice in one category is refused; a women's category refuses men
  expect((await api.post(`/api/admin/tournaments/${tid}/entries`, { data: { categoryId: os.id, playerIds: [players[0]] } })).status()).toBe(409);
  const wd = cats.find((c) => c.code === "WD")!;
  expect((await api.post(`/api/admin/tournaments/${tid}/entries`, { data: { categoryId: wd.id, playerIds: [players[0], players[1]] } })).status()).toBe(422);
  // the same players can also enter Men's Doubles (a player may play several categories)
  for (const pair of [[0, 1], [2, 3]]) expect((await api.post(`/api/admin/tournaments/${tid}/entries`, { data: { categoryId: md.id, playerIds: pair.map((i) => players[i]) } })).status()).toBe(201);

  const t = await (await api.get(`/api/admin/tournaments/${tid}`)).json();
  const osEntries = (t.teams as { id: string; categoryId: string; memberIds: string[] }[]).filter((e) => e.categoryId === os.id);
  const mdEntries = (t.teams as { id: string; categoryId: string }[]).filter((e) => e.categoryId === md.id);
  // straight knockout for OS, a one-match final for MD
  const osKo = await (await api.post(`/api/admin/tournaments/${tid}/stages`, { data: { name: "Open Singles · Knockout", type: "KNOCKOUT", categoryId: os.id, settings: { thirdPlace: false } } })).json();
  expect((await api.put(`/api/admin/stages/${osKo.id}/seeds`, { data: { teamIds: osEntries.map((e) => e.id), regenerate: true } })).ok()).toBeTruthy();
  const mdKo = await (await api.post(`/api/admin/tournaments/${tid}/stages`, { data: { name: "Men's Doubles · Final", type: "KNOCKOUT", categoryId: md.id, settings: { thirdPlace: false } } })).json();
  expect((await api.put(`/api/admin/stages/${mdKo.id}/seeds`, { data: { teamIds: mdEntries.map((e) => e.id), regenerate: true } })).ok()).toBeTruthy();

  const bundle = await (await api.get(`/api/admin/tournaments/${tid}/bundle`)).json();
  const osTies = bundle.ties.filter((x: { stageId: string }) => x.stageId === osKo.id);
  expect(osTies).toHaveLength(3); // 2 semis + final
  const semi = osTies.find((x: { teamAId: string | null; teamBId: string | null; round: number }) => x.round === 1 && x.teamAId && x.teamBId);
  // players are locked in automatically from the entry
  expect(semi.matches[0].lineupALocked && semi.matches[0].lineupBLocked).toBe(true);
  const semiPlayers = [...semi.matches[0].lineupA, ...semi.matches[0].lineupB].map((id: string) => names[players.indexOf(id)]);

  // ---------- public viewer ----------
  const viewer = await browser.newContext();
  const pub = await viewer.newPage();
  await pub.goto(`/t/${slug}`);
  await expect(pub.getByRole("heading", { name: "On court now" })).toBeVisible();

  // ---------- referee: court → category → match → serve → START ----------
  const phone = await browser.newContext({ ...devices["Pixel 7"] });
  const r = await phone.newPage();
  await r.goto(`/ref?t=${tid}`);
  await r.getByLabel("Username").fill(process.env.REF_USERNAME ?? "referee");
  await r.getByLabel("Password").fill(process.env.REF_PASSWORD ?? "ref12345");
  await r.getByRole("button", { name: "Sign in" }).click();
  await expect(r.getByText(/signed in as/)).toBeVisible();
  const tSel = r.getByLabel("Tournament");
  if (await tSel.isVisible().catch(() => false)) await tSel.selectOption(tid);
  await r.getByTestId("ref-court-Court-2").click();
  await r.getByTestId("ref-cat-OS").click();
  await r.getByPlaceholder("Type a player's name…").fill(semiPlayers[0].split(" ")[0].toLowerCase().slice(0, 3));
  await expect(r.getByTestId("ref-open-match")).toHaveCount(1);
  await r.getByTestId("ref-open-match").click();
  await r.getByTestId("ref-continue").click();
  await expect(r).toHaveURL(/\/ref\/[^?]+$/);
  await expect(r.getByTestId("court-chosen")).toHaveText("Court 2");
  await expect(r.getByText(semiPlayers[0]).first()).toBeVisible(); // locked entry players are shown, nothing to pick
  await r.getByTestId("serve-A").click();
  await r.getByTestId("start-match").click();
  await expect(r.getByTestId("score-call")).toHaveText("0-0");
  await r.locator("[data-testid=rally-A]:visible").click();
  await expect(r.getByTestId("score-call")).toHaveText("1-0");

  // live on the public home (On court now) with the court name
  await expect(pub.getByText("Court 2").first()).toBeVisible();
  await expect(pub.getByText(semiPlayers[0]).first()).toBeVisible();

  // ---------- a player can't be on two courts at once ----------
  const mdTie = bundle.ties.find((x: { stageId: string }) => x.stageId === mdKo.id);
  const mdMatch = mdTie.matches[0];
  const busy = await api.post(`/api/ref/${mdMatch.id}/events`, {
    data: { seq: 1, idempotencyKey: `e2e-${Date.now()}`, event: { type: "SETUP", payload: { firstServingTeam: "A", positions: { A: { right: mdMatch.lineupA[0], left: mdMatch.lineupA[1] }, B: { right: mdMatch.lineupB[0], left: mdMatch.lineupB[1] } } } } },
  });
  expect(busy.status()).toBe(409);
  expect((await busy.json()).error).toMatch(/still playing/);

  // finish the semi: the winner moves into the final with their player locked in
  await rally(r, "A", 10);
  await expect(r.getByRole("heading", { name: /win/ })).toBeVisible();
  const finalTie = async () => (await (await api.get(`/api/admin/tournaments/${tid}/bundle`)).json()).ties.find((x: { stageId: string; round: number }) => x.stageId === osKo.id && x.round === 2);
  await expect.poll(async () => { const f = await finalTie(); return [f.teamAId, f.teamBId]; }).toContain(semi.teamAId);
  const final = await finalTie();
  expect(final.matches[0].lineupA ?? final.matches[0].lineupB).toBeTruthy();

  // TV shows one card per court
  const tv = await viewer.newPage();
  await tv.setViewportSize({ width: 1600, height: 900 });
  await tv.goto(`/t/${slug}/tv`);
  await expect(tv.getByTestId("tv-court-card").first()).toBeVisible();

  await phone.close();
  await viewer.close();
  await api.delete(`/api/admin/tournaments/${tid}`);
});
