/* Open-tournament demo: players enter categories as singles or pairs (no teams).
 * MD: 2 groups of 4 → knockout · WD: straight knockout of 6 (top 2 seeds get byes) · XD: 2 groups of 3 · OS: knockout of 8.
 * Some results are in and two matches are live on different courts. */
import type { PrismaClient, Prisma } from "@prisma/client";
import { CATEGORY_PRESETS } from "../shared/presets";
import { DEFAULT_SETTINGS } from "../shared/api";
import { replay } from "../shared/scoring/engine";
import type { MatchConfig, Side } from "../shared/scoring/types";
import { generateStage, autoSchedule } from "../server/services/stageService";
import { appendEvent, recomputeTie } from "../server/services/matchService";
import { createEntry } from "../server/services/entryService";

export const OPEN_SLUG = "open-demo";
const ACTOR = "seed";
let rng = 7;
const rand = () => ((rng = (rng * 1103515245 + 12345) % 2147483648) / 2147483648);

const MEN = ["Arjun Sharma", "Rohan Iyer", "Vikram Mehta", "Kabir Reddy", "Ishaan Kapoor", "Dev Nair", "Aditya Gupta", "Nikhil Rao", "Sahil Singh", "Karan Das", "Rahul Joshi", "Aman Menon", "Varun Bhat", "Siddharth Pillai", "Yash Kulkarni", "Pranav Shetty"];
const WOMEN = ["Ananya Rao", "Diya Menon", "Meera Joshi", "Priya Das", "Saanvi Singh", "Kavya Gupta", "Riya Nair", "Isha Kapoor", "Tara Reddy", "Nisha Mehta", "Pooja Iyer", "Aditi Sharma"];

export async function seedOpen(prisma: PrismaClient) {
  const old = await prisma.tournament.findUnique({ where: { slug: OPEN_SLUG } });
  if (old) {
    await prisma.match.deleteMany({ where: { tournamentId: old.id } });
    await prisma.tie.deleteMany({ where: { tournamentId: old.id } });
    await prisma.tournament.delete({ where: { id: old.id } });
  }
  const ymd = new Date().toISOString().slice(0, 10);
  const t = await prisma.tournament.create({
    data: {
      slug: OPEN_SLUG,
      name: "City Open Pickleball Championship",
      mode: "OPEN",
      venue: "Riverside Sports Arena, Bengaluru",
      startDate: new Date(`${ymd}T00:00:00Z`),
      endDate: new Date(new Date(`${ymd}T00:00:00Z`).getTime() + 86400000),
      timezone: "Asia/Kolkata",
      ageCutoffDate: new Date("2026-01-01T00:00:00Z"),
      courtNames: ["Court 1", "Court 2", "Court 3", "Court 4", "Court 5", "Court 6"],
      settings: DEFAULT_SETTINGS as unknown as Prisma.InputJsonValue,
    },
  });
  const wanted = ["MD", "WD", "XD", "OS"];
  await prisma.category.createMany({
    data: CATEGORY_PRESETS.filter((c) => wanted.includes(c.code)).map((c) => ({ ...c, tournamentId: t.id, sortOrder: wanted.indexOf(c.code), scoringConfig: (c.scoringConfig ?? {}) as Prisma.InputJsonValue })),
  });
  const cats = await prisma.category.findMany({ where: { tournamentId: t.id } });
  const cat = (code: string) => cats.find((c) => c.code === code)!;

  const men = [];
  for (const [i, name] of MEN.entries())
    men.push(await prisma.player.create({ data: { tournamentId: t.id, name, gender: "MALE", dob: new Date(`${1980 + (i % 20)}-0${(i % 9) + 1}-1${i % 9}T00:00:00Z`), skill: Math.round((3 + rand() * 1.5) * 10) / 10, handedness: i % 5 === 2 ? "L" : "R" } }));
  const women = [];
  for (const [i, name] of WOMEN.entries())
    women.push(await prisma.player.create({ data: { tournamentId: t.id, name, gender: "FEMALE", dob: new Date(`${1984 + (i % 18)}-0${(i % 9) + 1}-2${i % 9}T00:00:00Z`), skill: Math.round((3 + rand() * 1.5) * 10) / 10, handedness: "R" } }));

  const enter = async (code: string, ids: string[], seed: number) => createEntry(t.id, { categoryId: cat(code).id, playerIds: ids, seed });
  const md = [];
  for (let i = 0; i < 8; i++) md.push(await enter("MD", [men[i * 2].id, men[i * 2 + 1].id], i + 1));
  const wd = [];
  for (let i = 0; i < 6; i++) wd.push(await enter("WD", [women[i * 2].id, women[i * 2 + 1].id], i + 1));
  const xd = [];
  for (let i = 0; i < 6; i++) xd.push(await enter("XD", [men[i * 2 + 1].id, women[i * 2].id], i + 1));
  const os = [];
  for (const i of [0, 2, 4, 6, 8, 10, 12, 14]) os.push(await enter("OS", [men[i].id], os.length + 1));

  // MD: groups → knockout
  const mdGroups = await prisma.stage.create({ data: { tournamentId: t.id, name: "Men's Doubles · Groups", type: "ROUND_ROBIN", order: 0, categoryId: cat("MD").id, settings: { qualifiersPerGroup: 2 } } });
  const ga = await prisma.group.create({ data: { stageId: mdGroups.id, name: "Group A", order: 0 } });
  const gb = await prisma.group.create({ data: { stageId: mdGroups.id, name: "Group B", order: 1 } });
  // snake seeding: 1,4,5,8 | 2,3,6,7
  await prisma.groupTeam.createMany({ data: [md[0], md[3], md[4], md[7]].map((e, seed) => ({ groupId: ga.id, teamId: e.id, seed })) });
  await prisma.groupTeam.createMany({ data: [md[1], md[2], md[5], md[6]].map((e, seed) => ({ groupId: gb.id, teamId: e.id, seed })) });
  await prisma.stage.create({ data: { tournamentId: t.id, name: "Men's Doubles · Knockout", type: "KNOCKOUT", order: 1, categoryId: cat("MD").id, settings: { thirdPlace: false, seedTeamIds: [] } } });
  // WD: straight knockout (6 entries → seeds 1 & 2 get byes)
  const wdKo = await prisma.stage.create({ data: { tournamentId: t.id, name: "Women's Doubles · Knockout", type: "KNOCKOUT", order: 2, categoryId: cat("WD").id, settings: { seedTeamIds: wd.map((e) => e.id) } } });
  // XD: two groups of 3
  const xdGroups = await prisma.stage.create({ data: { tournamentId: t.id, name: "Mixed Doubles · Groups", type: "ROUND_ROBIN", order: 3, categoryId: cat("XD").id, settings: { qualifiersPerGroup: 1 } } });
  const xa = await prisma.group.create({ data: { stageId: xdGroups.id, name: "Group A", order: 0 } });
  const xb = await prisma.group.create({ data: { stageId: xdGroups.id, name: "Group B", order: 1 } });
  await prisma.groupTeam.createMany({ data: [xd[0], xd[3], xd[4]].map((e, seed) => ({ groupId: xa.id, teamId: e.id, seed })) });
  await prisma.groupTeam.createMany({ data: [xd[1], xd[2], xd[5]].map((e, seed) => ({ groupId: xb.id, teamId: e.id, seed })) });
  // OS: knockout of 8
  const osKo = await prisma.stage.create({ data: { tournamentId: t.id, name: "Open Singles · Knockout", type: "KNOCKOUT", order: 4, categoryId: cat("OS").id, settings: { seedTeamIds: os.map((e) => e.id) } } });

  for (const s of [mdGroups, wdKo, xdGroups, osKo]) await generateStage(s.id);
  await autoSchedule(t.id, new Date(`${ymd}T03:30:00Z`).toISOString(), 25);

  async function play(matchId: string, favour: Side, stopAt?: number) {
    const m = await prisma.match.findUniqueOrThrow({ where: { id: matchId }, include: { tie: true, lineups: true } });
    const a = m.lineups.find((l) => l.teamId === m.tie.teamAId)!.playerIds;
    const b = m.lineups.find((l) => l.teamId === m.tie.teamBId)!.playerIds;
    let seq = 1;
    const send = (type: string, payload: Record<string, unknown>) => appendEvent(matchId, { seq: seq++, idempotencyKey: `seed-${matchId}-${seq}`, type: type as never, payload }, ACTOR);
    await send("SETUP", { firstServingTeam: "A", positions: { A: { right: a[0], left: a[1] ?? null }, B: { right: b[0], left: b[1] ?? null } }, teamAEnd: "NEAR", coinTossWinner: "A", coinTossChoice: "SERVE" });
    const config = m.config as unknown as MatchConfig;
    const dbl = config.format === "DOUBLES";
    const evs: { type: "RALLY"; payload: { winner: Side } }[] = [];
    for (let i = 0; i < 400; i++) {
      evs.push({ type: "RALLY", payload: { winner: rand() < 0.6 ? favour : favour === "A" ? "B" : "A" } });
      const s = replay(config, [{ type: "SETUP", payload: { firstServingTeam: "A", positions: { A: { right: "a", left: dbl ? "b" : null }, B: { right: "c", left: dbl ? "d" : null } } } }, ...evs]);
      if (stopAt && s.games[s.gameIndex].a + s.games[s.gameIndex].b >= stopAt) break;
      if (s.phase === "FINISHED") break;
    }
    for (const e of evs) await send(e.type, e.payload);
    await recomputeTie(m.tieId, { silent: true });
  }
  const firstMatches = async (stageId: string, round: number) =>
    (await prisma.tie.findMany({ where: { stageId, round, teamAId: { not: null }, teamBId: { not: null } }, include: { matches: true }, orderBy: [{ bracketPos: "asc" }, { createdAt: "asc" }] })).map((x) => x.matches[0]);

  // MD group round 1 done
  for (const [i, m] of (await firstMatches(mdGroups.id, 1)).entries()) await play(m.id, i % 2 ? "B" : "A");
  // WD quarter-finals done (both), semis now know their players
  for (const m of await firstMatches(wdKo.id, 1)) await play(m.id, "A");
  // OS quarter-finals: two done, one live
  const osQf = await firstMatches(osKo.id, 1);
  await play(osQf[0].id, "A");
  await play(osQf[1].id, "B");
  await play(osQf[2].id, "A", 13);
  // XD: one group match live (players not on court elsewhere)
  for (const m of await firstMatches(xdGroups.id, 1)) {
    try {
      await play(m.id, "B", 9);
      break;
    } catch {
      /* a player is on court elsewhere; try the next one */
    }
  }
  console.log(`Seeded open tournament "${t.name}" → /t/${OPEN_SLUG}`);
}
