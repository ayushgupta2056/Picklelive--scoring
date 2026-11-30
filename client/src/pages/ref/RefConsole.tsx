import { useEffect, useMemo, useState } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { ChevronRight, Loader2, LogOut, Plus, Whistle } from "@/components/ref/icons";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Field } from "@/components/ui/label";
import { Input, NativeSelect } from "@/components/ui/input";
import { CategoryBadge, StatusPill } from "@/components/match/bits";
import { Logo } from "@/components/Logo";
import { useBundle, useLookups } from "@/hooks/useBundle";
import { api, errorMessage } from "@/lib/api";
import { cn } from "@/lib/utils";
import type { MatchSummary, TieSummary, TournamentBundle } from "@shared/api";
import { busyConflicts, busyMessage } from "@shared/tie/teamBusy";

interface Me { admin: boolean; referee: boolean; refUsername?: string; email?: string }
interface TRow { id: string; slug: string; name: string }

const DONE = ["FINISHED", "WALKOVER", "RETIRED", "NOT_REQUIRED"];

/**
 * Referee console for the SHARED referee login: sign in once, then pick Team A, Team B, the tie, the court
 * and the category match. Scoring then continues in the normal referee wizard (lineups from dropdowns,
 * toss, sides, positions, games/points) at /ref/:matchId — no per-match link needed.
 */
export default function RefConsole() {
  const me = useQuery({ queryKey: ["me"], queryFn: () => api.get<Me>("/api/auth/me") });
  useEffect(() => {
    document.title = "Referee · PickleLive";
  }, []);
  if (me.isLoading) return <div className="grid min-h-dvh place-items-center"><Loader2 className="h-8 w-8 animate-spin" /></div>;
  if (!me.data?.referee && !me.data?.admin) return <RefLogin />;
  return <Chooser who={me.data.refUsername ?? me.data.email ?? "admin"} isRef={me.data.referee} />;
}

function RefLogin() {
  const qc = useQueryClient();
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [working, setWorking] = useState(false);
  return (
    <div className="grid min-h-dvh place-items-center p-4">
      <Card className="w-full max-w-sm p-5">
        <Logo />
        <h1 className="mt-5 flex items-center gap-2 font-display text-3xl font-bold uppercase tracking-wide"><Whistle className="h-7 w-7 text-lime-accent" /> Referee sign-in</h1>
        <p className="mt-1 text-sm text-muted-foreground">One shared login for all referees. Ask the tournament admin for it.</p>
        <form className="mt-5 grid gap-4" onSubmit={async (e) => {
          e.preventDefault();
          setWorking(true);
          try {
            await api.post("/api/auth/ref-login", { username, password });
            await qc.invalidateQueries({ queryKey: ["me"] });
          } catch (err) {
            toast.error(errorMessage(err));
          } finally {
            setWorking(false);
          }
        }}>
          <Field label="Username"><Input autoComplete="username" autoCapitalize="none" value={username} onChange={(e) => setUsername(e.target.value)} required className="h-14 text-lg" /></Field>
          <Field label="Password"><Input type="password" autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} required className="h-14 text-lg" /></Field>
          <Button type="submit" size="lg" className="h-14 text-lg" disabled={working}>{working && <Loader2 className="animate-spin" />} Sign in</Button>
        </form>
      </Card>
    </div>
  );
}

function Chooser({ who, isRef }: { who: string; isRef: boolean }) {
  const qc = useQueryClient();
  const nav = useNavigate();
  const [params, setParams] = useSearchParams();
  const list = useQuery({ queryKey: ["tournaments"], queryFn: () => api.get<TRow[]>("/api/public/tournaments") });
  const [chosenT, setChosenT] = useState(params.get("t") ?? "");
  const tid = chosenT && list.data?.some((t) => t.id === chosenT) ? chosenT : list.data?.[0]?.id ?? "";
  const slug = list.data?.find((t) => t.id === tid)?.slug;
  const q = useBundle(slug);
  const lk = useLookups(q.data);
  const b = q.data;

  // Nothing is prefilled: the referee picks teams → court → category, every time.
  const [teamA, setTeamA] = useState("");
  const [teamB, setTeamB] = useState("");
  const [court, setCourt] = useState("");
  const [tieId, setTieId] = useState<string | null>(null);
  const [matchId, setMatchId] = useState<string | null>(null);
  const [working, setWorking] = useState(false);

  useEffect(() => {
    if (tid && params.get("t") !== tid) setParams(new URLSearchParams({ t: tid }), { replace: true });
  }, [tid, params, setParams]);

  const ties = useMemo<TieSummary[]>(() => {
    if (!b || !teamA || !teamB) return [];
    return b.ties.filter((t) => (t.teamAId === teamA && t.teamBId === teamB) || (t.teamAId === teamB && t.teamBId === teamA));
  }, [b, teamA, teamB]);
  useEffect(() => {
    const pick = ties.length === 1 ? ties[0] : ties.find((t) => t.status === "IN_PROGRESS" || t.status === "DECIDED") ?? ties.find((t) => t.status === "SCHEDULED");
    setTieId(pick?.id ?? null);
    setMatchId(null);
  }, [ties]);
  const tie = ties.find((t) => t.id === tieId);
  const match = tie?.matches.find((m) => m.id === matchId);
  // one team, one tie at a time
  const busy = useMemo(() => (b && tie ? busyConflicts(b.ties, tie.id) : []), [b, tie]);
  const blocked = busy.length > 0;

  if (!b) return <div className="grid min-h-dvh place-items-center"><Loader2 className="h-8 w-8 animate-spin" /></div>;
  const team = (id: string | null | undefined) => lk.teams.get(id ?? "");
  const resuming = match && (match.status === "LIVE" || match.status === "PAUSED");
  const tournamentPicker = (list.data?.length ?? 0) > 1 && (
    <Field label="Tournament">
      <NativeSelect value={tid} onChange={(e) => { setChosenT(e.target.value); setTeamA(""); setTeamB(""); setCourt(""); }} className="h-14 text-base" data-testid="ref-tournament">
        {list.data!.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
      </NativeSelect>
    </Field>
  );
  const header = (
    <header className="sticky top-0 z-20 flex items-center gap-3 border-b bg-background/90 px-4 py-3 backdrop-blur">
      <Whistle className="h-6 w-6 text-lime-accent" />
      <div className="min-w-0 flex-1">
        <div className="font-display text-xl font-bold uppercase leading-none tracking-wide">Referee</div>
        <div className="truncate text-xs text-muted-foreground">{b.tournament.name} · signed in as {who}</div>
      </div>
      {isRef && (
        <Button variant="ghost" size="icon" aria-label="Sign out" onClick={async () => { await api.post("/api/auth/ref-logout"); qc.invalidateQueries({ queryKey: ["me"] }); }}><LogOut /></Button>
      )}
    </header>
  );
  if (b.tournament.mode === "OPEN") return <OpenChooser key={b.tournament.id} b={b} lk={lk} header={header} picker={tournamentPicker} />;

  const go = async () => {
    if (!match) return;
    setWorking(true);
    try {
      if (court && court !== match.court) await api.put(`/api/ref/${match.id}/court`, { court });
      nav(`/ref/${match.id}`);
    } catch (e) {
      toast.error(errorMessage(e));
    } finally {
      setWorking(false);
    }
  };

  return (
    <div className="mx-auto min-h-dvh max-w-xl pb-32">
      {header}

      <div className="space-y-6 p-4">
        {tournamentPicker}

        <Step n={1} title="Which two teams are playing?">
          <div className="grid gap-2">
            <NativeSelect value={teamA} onChange={(e) => setTeamA(e.target.value)} className="h-14 text-base" data-testid="ref-team-a" aria-label="First team">
              <option value="">First team…</option>
              {b.teams.map((t) => <option key={t.id} value={t.id} disabled={t.id === teamB}>{t.name}</option>)}
            </NativeSelect>
            <span className="text-center font-display text-lg font-bold text-muted-foreground">VS</span>
            <NativeSelect value={teamB} onChange={(e) => setTeamB(e.target.value)} className="h-14 text-base" data-testid="ref-team-b" aria-label="Second team">
              <option value="">Second team…</option>
              {b.teams.map((t) => <option key={t.id} value={t.id} disabled={t.id === teamA}>{t.name}</option>)}
            </NativeSelect>
          </div>
          {teamA && teamB && ties.length === 0 && (
            <div className="mt-3 rounded-xl border border-dashed p-4 text-sm">
              <p className="mb-3 text-muted-foreground">These two teams don't have a tie in the schedule.</p>
              <Button variant="outline" disabled={working} onClick={async () => {
                setWorking(true);
                try {
                  await api.post("/api/ref-session/ties", { tournamentId: b.tournament.id, teamAId: teamA, teamBId: teamB });
                  await qc.invalidateQueries({ queryKey: ["bundle", slug] });
                  toast.success("Extra tie created");
                } catch (e) {
                  toast.error(errorMessage(e));
                } finally {
                  setWorking(false);
                }
              }}><Plus /> Start an extra tie</Button>
            </div>
          )}
          {ties.length > 1 && (
            <div className="mt-3 grid gap-2">
              <p className="text-sm text-muted-foreground">These teams meet more than once. Which one?</p>
              {ties.map((t) => (
                <button key={t.id} type="button" onClick={() => { setTieId(t.id); setMatchId(null); }} aria-pressed={t.id === tieId}
                  className={cn("flex min-h-14 items-center gap-3 rounded-xl border p-3 text-left", t.id === tieId ? "border-lime bg-lime/10" : "hover:bg-accent")}>
                  <span className="min-w-0 flex-1 truncate font-semibold">{t.roundLabel}</span>
                  <span className="score-display text-xl">{t.scoreA}–{t.scoreB}</span>
                </button>
              ))}
            </div>
          )}
          {tie && busy.length > 0 && (
            <div role="alert" className="mt-3 rounded-xl border border-amber-500/50 bg-amber-500/10 p-3 text-sm font-semibold text-amber-600 dark:text-amber-300" data-testid="busy-warning">
              {busyMessage(busy, (id) => team(id)?.name ?? "A team")}
            </div>
          )}
        </Step>

        {tie && (
          <Step n={2} title="Which court?">
            <NativeSelect value={court} onChange={(e) => setCourt(e.target.value)} className="h-14 text-base" data-testid="ref-court" aria-label="Court">
              <option value="">Select court…</option>
              {b.tournament.courtNames.map((c) => <option key={c} value={c}>{c}</option>)}
            </NativeSelect>
          </Step>
        )}

        {tie && court && (
          <Step n={3} title="Which category?">
            <div className="grid gap-2" role="listbox" aria-label="Category matches">
              {tie.matches.map((m) => <MatchOption key={m.id} m={m} selected={m.id === matchId} onSelect={() => setMatchId(m.id)} lk={lk} />)}
            </div>
          </Step>
        )}
      </div>

      {match && (
        <div className="fixed inset-x-0 bottom-0 z-20 border-t bg-background/95 p-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] backdrop-blur">
          <div className="mx-auto max-w-xl">
            <Button size="lg" className="h-16 w-full text-lg font-black" disabled={working || (blocked && !resuming)} onClick={go} data-testid="ref-continue">
              {working && <Loader2 className="animate-spin" />}
              {resuming ? "Resume scoring" : "Next: choose players"} <ChevronRight />
            </Button>
            {blocked && !resuming && <p className="mt-1 text-center text-xs text-amber-500">One of these teams is still playing another tie.</p>}
          </div>
        </div>
      )}
    </div>
  );
}

function Step({ n, title, children }: { n: number; title: string; children: React.ReactNode }) {
  return (
    <section aria-label={title}>
      <h2 className="mb-2 flex items-center gap-2 font-display text-lg font-bold uppercase tracking-wide">
        <span className="grid h-7 w-7 place-items-center rounded-full bg-lime text-sm text-black">{n}</span> {title}
      </h2>
      {children}
    </section>
  );
}

function MatchOption({ m, selected, onSelect, lk }: { m: MatchSummary; selected: boolean; onSelect: () => void; lk: ReturnType<typeof useLookups> }) {
  const cat = lk.categories.get(m.categoryId);
  const done = DONE.includes(m.status);
  return (
    <button type="button" role="option" aria-selected={selected} disabled={done} onClick={onSelect} data-testid={`ref-cat-${cat?.code}`}
      className={cn("flex min-h-16 items-center gap-3 rounded-xl border p-3 text-left transition-colors", selected ? "border-lime bg-lime/10" : "hover:bg-accent", done && "cursor-not-allowed opacity-50 hover:bg-transparent")}>
      <span className="text-sm font-bold text-muted-foreground tnum">#{m.slotOrder}</span>
      <CategoryBadge category={cat} />
      <span className="min-w-0 flex-1">
        <span className="block truncate font-semibold">{cat?.name}{m.isDecider ? " · decider" : ""}</span>
        <span className="block text-xs text-muted-foreground">{m.bestOf === 1 ? "1 game" : `best of ${m.bestOf}`} to {m.pointsToWin}{done && m.games.length ? ` · ${m.games.map((g) => `${g.a}-${g.b}`).join(" ")}` : ""}</span>
      </span>
      <StatusPill status={m.status} />
    </button>
  );
}

/**
 * OPEN tournaments: no teams. The referee picks the court, then the category, then the match (players are
 * fixed per entry, so there is nothing to choose there), then serve and START on the next screen.
 */
function OpenChooser({ b, lk, header, picker }: { b: TournamentBundle; lk: ReturnType<typeof useLookups>; header: React.ReactNode; picker: React.ReactNode }) {
  const nav = useNavigate();
  const [court, setCourt] = useState("");
  const [catId, setCatId] = useState("");
  const [matchId, setMatchId] = useState<string | null>(null);
  const [q, setQ] = useState("");
  const [working, setWorking] = useState(false);
  const rows = useMemo(() => b.ties.filter((t) => t.teamAId && t.teamBId && t.matches[0]).map((t) => ({ t, m: t.matches[0] })), [b.ties]);
  // a player can't be on two courts at once
  const onCourt = useMemo(() => {
    const map = new Map<string, MatchSummary>();
    for (const { m } of rows) if (m.status === "LIVE" || m.status === "PAUSED") for (const id of [...(m.lineupA ?? []), ...(m.lineupB ?? [])]) map.set(id, m);
    return map;
  }, [rows]);
  const busyFor = (m: MatchSummary) => {
    if (m.status === "LIVE" || m.status === "PAUSED") return null;
    const clash = [...(m.lineupA ?? []), ...(m.lineupB ?? [])].filter((id) => onCourt.has(id) && onCourt.get(id)!.id !== m.id);
    if (!clash.length) return null;
    const other = onCourt.get(clash[0])!;
    return `${clash.map((id) => lk.players.get(id)?.name).join(" & ")} ${clash.length > 1 ? "are" : "is"} still playing ${lk.categories.get(other.categoryId)?.code}${other.court ? ` on ${other.court}` : ""}`;
  };
  const cats = b.categories.filter((c) => rows.some(({ m }) => m.categoryId === c.id));
  const needle = q.trim().toLowerCase();
  const rank = (m: MatchSummary) => (m.status === "LIVE" || m.status === "PAUSED" ? 0 : m.court === court ? 1 : 2);
  const options = rows
    .filter(({ m }) => m.categoryId === catId && !DONE.includes(m.status))
    .filter(({ t }) => !needle || [t.teamAId, t.teamBId].some((id) => lk.teams.get(id ?? "")?.name.toLowerCase().includes(needle)))
    .sort((x, y) => rank(x.m) - rank(y.m) || (x.m.scheduledAt ?? "9").localeCompare(y.m.scheduledAt ?? "9"));
  const chosen = rows.find(({ m }) => m.id === matchId);
  const chosenBusy = chosen ? busyFor(chosen.m) : null;
  const resuming = chosen && (chosen.m.status === "LIVE" || chosen.m.status === "PAUSED");
  const go = async () => {
    if (!chosen) return;
    setWorking(true);
    try {
      if (court && court !== chosen.m.court) await api.put(`/api/ref/${chosen.m.id}/court`, { court });
      nav(`/ref/${chosen.m.id}`);
    } catch (e) {
      toast.error(errorMessage(e));
    } finally {
      setWorking(false);
    }
  };
  return (
    <div className="mx-auto min-h-dvh max-w-xl pb-36">
      {header}
      <div className="space-y-6 p-4">
        {picker}
        <Step n={1} title="Which court are you on?">
          <div className="grid grid-cols-3 gap-2" role="radiogroup" aria-label="Court">
            {b.tournament.courtNames.map((c) => (
              <button key={c} type="button" role="radio" aria-checked={court === c} onClick={() => { setCourt(c); setMatchId(null); }} data-testid={`ref-court-${c.replace(/\s+/g, "-")}`}
                className={cn("h-14 rounded-xl border-2 font-display text-lg font-bold uppercase", court === c ? "border-lime bg-lime/15" : "hover:bg-accent")}>{c}</button>
            ))}
          </div>
        </Step>
        {court && (
          <Step n={2} title="Which category?">
            <div className="grid grid-cols-2 gap-2" role="radiogroup" aria-label="Category">
              {cats.map((c) => {
                const left = rows.filter(({ m }) => m.categoryId === c.id && !DONE.includes(m.status)).length;
                return (
                  <button key={c.id} type="button" role="radio" aria-checked={catId === c.id} onClick={() => { setCatId(c.id); setMatchId(null); setQ(""); }} data-testid={`ref-cat-${c.code}`}
                    className={cn("flex min-h-16 items-center gap-2 rounded-xl border-2 p-3 text-left", catId === c.id ? "border-lime bg-lime/10" : "hover:bg-accent")}>
                    <span className="h-3 w-3 shrink-0 rounded-full" style={{ background: c.color }} aria-hidden />
                    <span className="min-w-0 flex-1"><span className="block truncate font-semibold">{c.name}</span><span className="text-xs text-muted-foreground">{left} to play</span></span>
                  </button>
                );
              })}
            </div>
          </Step>
        )}
        {court && catId && (
          <Step n={3} title="Which match?">
            <Input placeholder="Type a player's name…" value={q} onChange={(e) => setQ(e.target.value)} className="mb-2 h-12 text-base" aria-label="Search matches by player" />
            <div className="grid gap-2" role="listbox" aria-label="Matches">
              {options.length === 0 && <p className="rounded-xl border border-dashed p-4 text-sm text-muted-foreground">No matches waiting in this category{needle ? ` for “${q}”` : ""}.</p>}
              {options.map(({ t, m }) => {
                const busy = busyFor(m);
                const live = m.status === "LIVE" || m.status === "PAUSED";
                return (
                  <button key={m.id} type="button" role="option" aria-selected={m.id === matchId} onClick={() => setMatchId(m.id)} data-testid="ref-open-match"
                    className={cn("grid gap-1 rounded-xl border-2 p-3 text-left", m.id === matchId ? "border-lime bg-lime/10" : "hover:bg-accent", busy && "opacity-70")}>
                    <span className="flex items-center gap-2 text-xs text-muted-foreground">
                      <span className="font-semibold">{t.roundLabel}</span>
                      {m.court && <span>· {m.court}</span>}
                      <span className="ml-auto"><StatusPill status={m.status} /></span>
                    </span>
                    <span className="font-semibold leading-snug">{lk.teams.get(t.teamAId ?? "")?.name}</span>
                    <span className="text-xs font-bold text-muted-foreground">VS</span>
                    <span className="font-semibold leading-snug">{lk.teams.get(t.teamBId ?? "")?.name}</span>
                    {live && m.live && <span className="score-display text-xl">{m.live.score.a}–{m.live.score.b}</span>}
                    {busy && <span className="text-xs font-semibold text-amber-600 dark:text-amber-300">{busy}</span>}
                  </button>
                );
              })}
            </div>
          </Step>
        )}
      </div>
      {chosen && (
        <div className="fixed inset-x-0 bottom-0 z-20 border-t bg-background/95 p-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] backdrop-blur">
          <div className="mx-auto max-w-xl">
            <Button size="lg" className="h-16 w-full text-lg font-black" disabled={working || (!!chosenBusy && !resuming)} onClick={go} data-testid="ref-continue">
              {working && <Loader2 className="animate-spin" />}
              {resuming ? "Resume scoring" : "Next: serve & start"} <ChevronRight />
            </Button>
            {chosenBusy && !resuming && <p className="mt-1 text-center text-xs text-amber-500" data-testid="busy-warning">{chosenBusy}. Finish that match first.</p>}
          </div>
        </div>
      )}
    </div>
  );
}
