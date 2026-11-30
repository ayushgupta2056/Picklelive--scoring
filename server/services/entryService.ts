import type { Prisma } from "@prisma/client";
import { prisma } from "../db";
import { HttpError } from "../errors";
import { validateLineup, type EligPlayer } from "@shared/eligibility/eligibility";
import { parseCsv } from "@shared/csv";
import { categoryRules, isoDate } from "./serialize";

type Tx = Prisma.TransactionClient | typeof prisma;

/**
 * OPEN tournaments: an ENTRY is a player (singles) or pair (doubles) in exactly one category.
 * Stored as a Team row with categoryId + memberIds so draws, standings, brackets, TV and scoring all reuse
 * the existing machinery; every fixture is a one-match "tie".
 */
const PALETTE = ["#3B82F6", "#EF4444", "#10B981", "#F59E0B", "#A855F7", "#EC4899", "#06B6D4", "#84CC16", "#F97316", "#6366F1", "#14B8A6", "#E11D48"];

export function entryName(players: { name: string }[]): string {
  return players.map((p) => p.name).join(" / ");
}

/** Short, readable chip code from surnames: "SHARMA" (singles) or "SHA·IYE" (doubles); unique per tournament. */
export function entryCode(players: { name: string }[]): string {
  const sur = (n: string) => (n.trim().split(/\s+/).pop() ?? n).toUpperCase().replace(/[^A-Z0-9]/g, "");
  return players.length === 1 ? sur(players[0].name).slice(0, 7) || "P" : players.map((p) => sur(p.name).slice(0, 3)).join("·");
}

async function nextCode(tx: Tx, tournamentId: string, players: { name: string }[]) {
  const n = await tx.team.count({ where: { tournamentId } });
  const base = entryCode(players);
  const color = PALETTE[n % PALETTE.length];
  for (let i = 1; ; i++) {
    const code = i === 1 ? base : `${base}${i}`;
    if (!(await tx.team.findFirst({ where: { tournamentId, code } }))) return { code, color };
  }
}

export async function checkEntry(tournamentId: string, categoryId: string, playerIds: string[], excludeEntryId?: string) {
  const t = await prisma.tournament.findUniqueOrThrow({ where: { id: tournamentId } });
  const cat = await prisma.category.findFirst({ where: { id: categoryId, tournamentId } });
  if (!cat) throw new HttpError(400, "Unknown category");
  const need = cat.format === "DOUBLES" ? 2 : 1;
  if (playerIds.length !== need || new Set(playerIds).size !== need) throw new HttpError(400, `${cat.name} needs ${need} player${need > 1 ? "s" : ""}`);
  const players = await prisma.player.findMany({ where: { id: { in: playerIds }, tournamentId } });
  if (players.length !== need) throw new HttpError(400, "Unknown player");
  const already = await prisma.team.findMany({ where: { tournamentId, categoryId, id: excludeEntryId ? { not: excludeEntryId } : undefined } });
  const dupe = players.filter((p) => already.some((e) => e.memberIds.includes(p.id)));
  const elig: EligPlayer[] = playerIds.map((id) => {
    const p = players.find((x) => x.id === id)!;
    return { id: p.id, name: p.name, gender: p.gender, dob: isoDate(p.dob), skill: p.skill, teamId: "entry" };
  });
  const v = validateLineup(elig, categoryRules(cat), { cutoffDate: isoDate(t.ageCutoffDate)!, teamId: "entry", rosterIds: playerIds });
  const errors = [...v.errors, ...dupe.map((p) => `${p.name} is already entered in ${cat.name}`)];
  return { cat, players: playerIds.map((id) => players.find((p) => p.id === id)!), errors };
}

export async function createEntry(tournamentId: string, input: { categoryId: string; playerIds: string[]; seed?: number | null; overrideReason?: string | null }) {
  const { players, errors } = await checkEntry(tournamentId, input.categoryId, input.playerIds);
  const dupeErrors = errors.filter((e) => e.includes("already entered"));
  if (dupeErrors.length) throw new HttpError(409, dupeErrors.join("; "));
  if (errors.length && !input.overrideReason?.trim()) throw new HttpError(422, "Entry not eligible", { errors });
  const { code, color } = await nextCode(prisma, tournamentId, players);
  return prisma.team.create({
    data: { tournamentId, categoryId: input.categoryId, memberIds: input.playerIds, name: entryName(players), code, color, seed: input.seed ?? null },
  });
}

/** Lock each entry's members in as the lineup of its matches (open mode: players are fixed per entry). */
export async function ensureEntryLineups(tieId: string, tx: Tx = prisma) {
  const tie = await tx.tie.findUnique({ where: { id: tieId }, include: { matches: { include: { lineups: true } }, teamA: true, teamB: true } });
  if (!tie) return;
  for (const team of [tie.teamA, tie.teamB]) {
    if (!team || !team.memberIds.length) continue;
    for (const m of tie.matches) {
      const cur = m.lineups.find((l) => l.teamId === team.id);
      if (cur) continue;
      await tx.matchLineup.create({ data: { matchId: m.id, teamId: team.id, playerIds: team.memberIds, locked: true, submittedAt: new Date(), submittedBy: "entry" } });
      if (m.status === "SCHEDULED") await tx.match.update({ where: { id: m.id }, data: { status: "LINEUP" } });
    }
  }
  // drop auto lineups of entries no longer in this tie (e.g. a knockout result was undone)
  const ids = [tie.teamAId, tie.teamBId].filter(Boolean) as string[];
  for (const m of tie.matches) {
    for (const l of m.lineups) {
      if (!ids.includes(l.teamId) && l.submittedBy === "entry" && m.seq === 0) await tx.matchLineup.delete({ where: { id: l.id } });
    }
  }
}

/** CSV: category_code, player1, player2 (doubles), seed. Players are matched by name (case-insensitive). */
export async function importEntries(tournamentId: string, csv: string, dryRun: boolean) {
  const rows = parseCsv(csv);
  if (!rows.length) return { report: [{ row: 0, ok: false, errors: ["File is empty"] }], valid: 0, invalid: 1, created: 0 };
  const header = rows[0].map((h) => h.trim().toLowerCase().replace(/\s+/g, "_"));
  const col = (k: string) => header.indexOf(k);
  if (col("category_code") < 0 || col("player1") < 0) return { report: [{ row: 1, ok: false, errors: ["Header must include: category_code, player1 (and player2 for doubles), optional seed"] }], valid: 0, invalid: 1, created: 0 };
  const cats = await prisma.category.findMany({ where: { tournamentId } });
  const players = await prisma.player.findMany({ where: { tournamentId } });
  const byName = (n: string) => players.filter((p) => p.name.trim().toLowerCase() === n.trim().toLowerCase());
  const report: { row: number; ok: boolean; errors: string[] }[] = [];
  const toCreate: { categoryId: string; playerIds: string[]; seed: number | null }[] = [];
  const seenInFile = new Map<string, Set<string>>();
  for (let i = 1; i < rows.length; i++) {
    const r = rows[i];
    const get = (k: string) => (col(k) >= 0 ? (r[col(k)] ?? "").trim() : "");
    const errors: string[] = [];
    const cat = cats.find((c) => c.code.toUpperCase() === get("category_code").toUpperCase());
    if (!cat) errors.push(`Unknown category code "${get("category_code")}"`);
    const names = [get("player1"), get("player2")].filter(Boolean);
    const ids: string[] = [];
    for (const n of names) {
      const m = byName(n);
      if (!m.length) errors.push(`No player named "${n}"`);
      else if (m.length > 1) errors.push(`More than one player named "${n}"`);
      else ids.push(m[0].id);
    }
    const seedRaw = get("seed");
    const seed = seedRaw ? Number(seedRaw) : null;
    if (seedRaw && (!Number.isInteger(seed) || seed! < 1)) errors.push(`Invalid seed "${seedRaw}"`);
    if (cat && !errors.length) {
      const chk = await checkEntry(tournamentId, cat.id, ids);
      errors.push(...chk.errors);
      const seen = seenInFile.get(cat.id) ?? new Set<string>();
      for (const id of ids) if (seen.has(id)) errors.push(`${players.find((p) => p.id === id)?.name} appears twice in ${cat.code} in this file`);
      ids.forEach((id) => seen.add(id));
      seenInFile.set(cat.id, seen);
    }
    report.push({ row: i + 1, ok: errors.length === 0, errors: [...new Set(errors)] });
    if (!errors.length && cat) toCreate.push({ categoryId: cat.id, playerIds: ids, seed });
  }
  let created = 0;
  if (!dryRun) for (const e of toCreate) {
    await createEntry(tournamentId, e);
    created++;
  }
  return { report, valid: toCreate.length, invalid: report.filter((r) => !r.ok).length, created };
}

/** A player can't be on two courts at once: another started, unfinished match uses one of this match's players. */
export async function playerBusyMessage(matchId: string, tx: Tx = prisma): Promise<string | null> {
  const m = await tx.match.findUnique({ where: { id: matchId }, include: { lineups: true } });
  if (!m) return null;
  const ids = m.lineups.flatMap((l) => l.playerIds);
  if (!ids.length) return null;
  const others = await tx.match.findMany({
    where: {
      tournamentId: m.tournamentId,
      id: { not: matchId },
      OR: [{ status: { in: ["LIVE", "PAUSED"] } }, { seq: { gt: 0 }, status: { notIn: ["FINISHED", "WALKOVER", "RETIRED", "NOT_REQUIRED"] } }],
      lineups: { some: { playerIds: { hasSome: ids } } },
    },
    include: { lineups: true, category: true },
  });
  if (!others.length) return null;
  const o = others[0];
  const clash = ids.filter((id) => o.lineups.some((l) => l.playerIds.includes(id)));
  const names = (await tx.player.findMany({ where: { id: { in: clash } } })).map((p) => p.name);
  return `${names.join(" & ") || "A player"} ${names.length > 1 ? "are" : "is"} still playing ${o.category.name}${o.court ? ` on ${o.court}` : ""}. Finish that match first.`;
}
