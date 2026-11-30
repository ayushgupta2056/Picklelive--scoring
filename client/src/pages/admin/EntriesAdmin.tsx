import { useMemo, useState } from "react";
import { FileUp, Plus, Trash2, UserPlus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Dialog, DialogContent } from "@/components/ui/dialog";
import { Field } from "@/components/ui/label";
import { Input } from "@/components/ui/input";
import { EmptyState } from "@/components/match/bits";
import { PlayerSearch } from "@/components/match/PlayerSearch";
import { api } from "@/lib/api";
import { cn } from "@/lib/utils";
import { ageGroupLabel, checkPlayer } from "@shared/eligibility/eligibility";
import { ENTRY_CSV_TEMPLATE } from "@shared/csv";
import type { PublicCategory, RefLineupPlayer } from "@shared/api";
import { useA, useAct } from "./data";
import type { ACategory } from "./types";
import { ConfirmButton, PageHeader } from "./ui";
import { CsvImportDialog } from "./PlayersAdmin";

const rulesOf = (c: ACategory) => ({ format: c.format, genderRule: c.genderRule, ageRule: { type: c.ageRuleType, min: c.ageMin, max: c.ageMax }, skillMin: c.skillMin, skillMax: c.skillMax });

/** OPEN tournaments: players (singles) or pairs (doubles) enter categories. Each entry then appears in that category's draw. */
export default function EntriesAdmin() {
  const { t, tid, b } = useA();
  const act = useAct();
  const [catId, setCatId] = useState(t.categories[0]?.id ?? "");
  const [adding, setAdding] = useState(false);
  const [csvOpen, setCsvOpen] = useState(false);
  const cat = t.categories.find((c) => c.id === catId);
  const entries = t.teams.filter((e) => e.categoryId === catId).sort((a, c) => (a.seed ?? 999) - (c.seed ?? 999) || a.name.localeCompare(c.name));
  const inDraw = new Set(b.ties.flatMap((x) => [x.teamAId, x.teamBId]).filter(Boolean) as string[]);
  const pname = (id: string) => t.players.find((p) => p.id === id)?.name ?? "?";
  return (
    <div>
      <PageHeader title="Entries" description="Who is playing which category. Add a player (singles) or a pair (doubles) to a category; then build that category's draw on the Stages page.">
        <Button variant="outline" onClick={() => setCsvOpen(true)}><FileUp /> Import CSV</Button>
        <Button onClick={() => setAdding(true)} disabled={!cat} data-testid="add-entry"><UserPlus /> Add entry</Button>
      </PageHeader>
      <div className="mb-4 flex flex-wrap gap-2" role="tablist" aria-label="Category">
        {t.categories.map((c) => {
          const n = t.teams.filter((e) => e.categoryId === c.id).length;
          return (
            <button key={c.id} role="tab" aria-selected={c.id === catId} onClick={() => setCatId(c.id)}
              className={cn("flex h-11 items-center gap-2 rounded-full border px-4 text-sm font-semibold", c.id === catId ? "border-lime bg-lime/15 text-lime-accent" : "hover:bg-accent")}>
              <span className="h-2.5 w-2.5 rounded-full" style={{ background: c.color }} /> {c.name} <span className="rounded-full bg-muted px-2 text-xs tnum">{n}</span>
            </button>
          );
        })}
      </div>
      {!t.players.length && <EmptyState title="Add players first">Entries are made from your player list (Players page or CSV import).</EmptyState>}
      {cat && t.players.length > 0 && (entries.length === 0
        ? <EmptyState icon={<Plus className="h-8 w-8" />} title={`No entries in ${cat.name} yet`}>Use “Add entry” or import a CSV.</EmptyState>
        : (
          <div className="grid gap-2 sm:grid-cols-2 xl:grid-cols-3">
            {entries.map((e) => (
              <Card key={e.id} className="flex items-center gap-3 p-3" data-testid="entry-row">
                <span className="grid h-10 w-10 shrink-0 place-items-center rounded-full text-sm font-black text-white" style={{ background: e.color }}>{e.seed ?? "–"}</span>
                <div className="min-w-0 flex-1">
                  <div className="truncate font-bold">{e.memberIds.map(pname).join(" / ")}</div>
                  <div className="text-xs text-muted-foreground">{e.code}{inDraw.has(e.id) ? " · in the draw" : ""}</div>
                </div>
                <Input type="number" min={1} aria-label="Seed" placeholder="Seed" className="h-10 w-20" defaultValue={e.seed ?? ""}
                  onBlur={(x) => { const v = x.target.value ? Number(x.target.value) : null; if (v !== e.seed) act(() => api.patch(`/api/admin/entries/${e.id}`, { seed: v }), "Seed saved"); }} />
                <ConfirmButton variant="ghost" size="icon" aria-label="Remove entry" title={`Remove ${e.name}?`} confirmLabel="Remove" onConfirm={() => act(() => api.del(`/api/admin/teams/${e.id}`), "Entry removed")}><Trash2 /></ConfirmButton>
              </Card>
            ))}
          </div>
        ))}
      {cat && <AddEntry open={adding} onOpenChange={setAdding} cat={cat} />}
      <CsvImportDialog open={csvOpen} onOpenChange={setCsvOpen} endpoint={`/api/admin/tournaments/${tid}/entries/import`} noun="entries" template={ENTRY_CSV_TEMPLATE} templateName="entries-template.csv"
        title="Import entries from CSV" description={`Columns: category_code (${t.categories.map((c) => c.code).join(", ")}), player1, player2 (doubles), seed. Player names must match your player list.`} />
    </div>
  );
}

function AddEntry({ open, onOpenChange, cat }: { open: boolean; onOpenChange: (o: boolean) => void; cat: ACategory }) {
  const { t, tid } = useA();
  const act = useAct();
  const [ids, setIds] = useState<string[]>([]);
  const [seed, setSeed] = useState("");
  const entered = useMemo(() => new Set(t.teams.filter((e) => e.categoryId === cat.id).flatMap((e) => e.memberIds)), [t.teams, cat.id]);
  const roster: RefLineupPlayer[] = useMemo(() => {
    const allIds = t.players.map((p) => p.id);
    return t.players.map((p) => {
      const r = checkPlayer({ id: p.id, name: p.name, gender: p.gender, dob: p.dob, skill: p.skill, teamId: "x" }, rulesOf(cat), { cutoffDate: t.ageCutoffDate, teamId: "x", rosterIds: allIds });
      const reasons = [...r.reasons, ...(entered.has(p.id) ? [`already in ${cat.code}`] : [])];
      return { id: p.id, name: p.name, gender: p.gender, ageGroup: ageGroupLabel(p.dob, t.ageCutoffDate), jersey: p.jersey, eligible: !reasons.length, reasons };
    });
  }, [t.players, t.ageCutoffDate, cat, entered]);
  const need = cat.format === "DOUBLES" ? 2 : 1;
  const ready = ids.filter(Boolean).length === need;
  const close = () => { setIds([]); setSeed(""); onOpenChange(false); };
  return (
    <Dialog open={open} onOpenChange={(o) => (o ? onOpenChange(true) : close())}>
      <DialogContent title={`Add entry · ${cat.name}`} description={need === 2 ? "Pick the two partners. Type a few letters to search." : "Pick the player. Type a few letters to search."}>
        <PlayerSearch roster={roster} category={cat as unknown as PublicCategory} value={ids} onChange={setIds} teamCode="entry" />
        <Field label="Seed (optional)" hint="1 = top seed. Seeds decide knockout positions and byes."><Input type="number" min={1} value={seed} onChange={(e) => setSeed(e.target.value)} className="w-28" /></Field>
        <Button disabled={!ready} data-testid="save-entry" onClick={async () => {
          const r = await act(() => api.post(`/api/admin/tournaments/${tid}/entries`, { categoryId: cat.id, playerIds: ids.filter(Boolean), seed: seed ? Number(seed) : null }), "Entry added");
          if (r) close();
        }}>Add to {cat.code}</Button>
      </DialogContent>
    </Dialog>
  );
}
