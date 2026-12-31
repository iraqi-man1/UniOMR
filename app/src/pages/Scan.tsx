import { Columns2, Copy, Eraser, Pencil, Smartphone, Sparkles, Brain, Users, AlertTriangle, ArrowLeft, Bug, Check, ChevronLeft, ChevronRight, FileUp, KeyRound, Play, RotateCcw, ScanLine, Trash2, ZoomIn, ZoomOut } from "lucide-react";
import { groupLabel, groupTitle } from "@/lib/groups";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ErrorPanel } from "@/components/shell/EngineError";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { Input, Select } from "@/components/ui/input";
import { ExamHeader } from "@/components/ExamHeader";
import { InBar, StepStrip } from "@/components/StepStrip";
import { examStage } from "@/lib/examstage";
import { endReviewRound, reviewBack, reviewPlace, searchPapers, sortPapers, statusKey, type PaperSort } from "@/lib/papers";
import { StudentPicker } from "./StudentPicker";
import { Badge, Card, EmptyState, PageHeader, Segmented, Spinner, Switch } from "@/components/ui/misc";
import { PageSkeleton, TableSkeleton } from "@/components/ui/motion";
import { AnswerGrid, KeySheetCard } from "./AnswerGrid";
import { LiveRun, type Run } from "./LiveRun";
import { VirtualRows } from "@/components/ui/virtual";
import { useJob } from "@/lib/job";
import { DropHint, useDropZone } from "@/lib/drop";
import { importPct } from "@/components/shell/JobBar";
import { ExamStudentsCard } from "./ExamStudents";
import { GradeBar } from "./GradeBar";
import { useToast, useUndoDelete } from "@/components/ui/toast";
import { StudentHover } from "./StudentCard";
import { useConfirm } from "@/components/ui/confirm";
import { Checkbox } from "@/components/ui/check";
import { useContextMenu } from "@/components/ui/contextmenu";
import { SelectionBar } from "@/components/ui/selectionbar";
import { useNavPrefs } from "@/lib/navprefs";
import { api, fileToBase64, isTauri, pickOpenPaths } from "@/lib/engine";
import { useI18n, type TKey } from "@/lib/i18n";
import { engineText } from "@/lib/enginetext";
import { navigate } from "@/lib/router";
import type { Exam, IdSuggestion, Learned, PaperDetail, PaperRow, Student } from "@/lib/types";
import { useAsync } from "@/lib/useAsync";
import { cn } from "@/lib/utils";
import { useCelebrate } from "@/components/ui/celebrate";
import { useUnsavedGuard } from "@/lib/guard";
import { Hint } from "@/components/ui/hint";
import { MobileScanDialog } from "./MobileScan";

const LETTERS = "ABCDE";
const STATUS_TONE = { pending: "neutral", processed: "success", needs_review: "warning", failed: "danger", approved: "accent" } as const;

export function NoExams() {
  const { t } = useI18n();
  return <Card><EmptyState icon={<ScanLine />} title={t("ex.empty")} body={t("ex.emptyHint")} action={<Button variant="primary" onClick={() => navigate("/exams")}>{t("ex.new")}</Button>} /></Card>;
}

export function ScanPage({ examId, reviewId }: { examId?: number; reviewId?: number }) {
  const { t } = useI18n();
  const exams = useAsync(() => api.exams.list(), []);
  if (exams.error) return <ErrorPanel error={exams.error} onRetry={exams.reload} />;
  if (exams.data && !exams.data.length) return <><PageHeader title={t("sc.title")} subtitle={t("sc.subtitle")} /><NoExams /></>;
  if (examId && reviewId) return <Review key={reviewId} examId={examId} paperId={reviewId} />;
  return (
    <>
      <ExamHeader base="scan" title={t("sc.title")} subtitle={t("sc.subtitle")} examId={examId} exams={exams.data}
        actions={(exams.data?.length ?? 0) > 1 && <Button variant="ghost" onClick={() => navigate(`/scan/dual${examId ? `/${examId}` : ""}`)}><Columns2 />{t("dual.button")}</Button>} />
      {examId ? <ScanBoard key={examId} examId={examId} /> : <PageSkeleton header={false} stats={0} />}
    </>
  );
}

function ScanBoard({ examId }: { examId: number }) {
  const { t } = useI18n();
  const [shift, setShift] = useState("M");
  const toast = useToast();
  const exam = useAsync(() => api.exams.get(examId), [examId]);
  const papers = useAsync(() => api.scan.list(examId), [examId]);
  const [filter, setFilter] = useState<string>("");
  const job = useJob();
  const listRef = useRef<HTMLDivElement>(null);
  // Which group these sheets belong to, chosen at import: shifts always; forms
  // (A, B, ...) when the sheet itself has no form bubbles to read.
  const xd = exam.data;
  const chooseAtImport = !!xd && (xd.version_letters?.length ?? 1) > 1 &&
    (xd.key_by === "shift" || ((!xd.key_by || xd.key_by === "version") && !(xd.sheet_versions?.length)));
  useEffect(() => { if (xd && !xd.version_letters.includes(shift)) setShift(xd.version_letters[0]); }, [xd?.version_letters?.join()]);
  const fileRef = useRef<HTMLInputElement>(null);
  const [picked, setSelected] = useState<Set<number>>(new Set());
  const [view, setView] = useState<"grid" | "list">("grid");
  const [gridTick, setGridTick] = useState(0);
  const [query, setQuery] = useState("");
  const [sort, setSort] = useState<PaperSort>("scan");
  useEffect(() => { endReviewRound(); }, []);
  const [phone, setPhone] = useState(false);
  // Finished set-up steps fold to one line, so the sheets are on the screen;
  // one of them can be opened again.
  const [openStep, setOpenStep] = useState<"key" | "list" | null>(null);
  // Drag down the checkboxes to (un)select many sheets at once.
  const drag = useRef<boolean | null>(null);
  useEffect(() => { const up = () => { drag.current = null; }; window.addEventListener("pointerup", up); return () => window.removeEventListener("pointerup", up); }, []);
  const setOne = (id: number, v: boolean) => setSelected((cur) => { if (cur.has(id) === v) return cur; const n = new Set(cur); if (v) n.add(id); else n.delete(id); return n; });

  const undo = useUndoDelete();
  const menu = useContextMenu();
  const { prefs: navPrefs } = useNavPrefs();
  const removePapers = (ids: number[]) => {
    setSelected(new Set());
    undo.remove(ids, t("ux.papersDeleted", { n: ids.length }), t("ux.undo"), () => api.scan.remove(ids).then(() => { void papers.reload(); void exam.reload(); setGridTick((x) => x + 1); }));
  };
  const rows = (papers.data ?? []).filter((p) => !undo.hidden.has(p.id));
  const counts = useMemo(() => {
    const c: Record<string, number> = {};
    for (const r of rows) c[r.status] = (c[r.status] ?? 0) + 1;
    return c;
  }, [rows]);

  // Papers are sent in batches; the engine recognises each batch in parallel
  // on all CPU cores. Batch size = 2 x workers keeps every core busy while the
  // progress bar still moves often.
  const workers = useRef(1);
  useEffect(() => {
    api.scan.warmUp().then((r) => { workers.current = Math.max(1, r.workers); }).catch(() => {});
  }, []);
  // Grading runs in the engine in the background: leave this page and the
  // progress stays at the top of the app.
  const process = useCallback(async (ids: number[]) => {
    try {
      await job.start(examId, ids);
    } catch (e) {
      toast("error", (e as Error).message);
    }
  }, [job, examId, toast]);
  const mine = job.job && job.job.exam_id === examId ? job.job : null;
  const run: Run | null = mine ? {
    n: mine.total, done: mine.done ?? 0, start: Date.now() - (mine.elapsed ?? 0) * 1000, elapsed: mine.elapsed,
    papers: (mine.recent ?? []) as unknown as PaperRow[], finished: mine.running ? undefined : Date.now(),
    counts: { ok: mine.ok ?? 0, review: mine.review ?? 0, failed: mine.failed ?? 0 },
    importing: mine.phase === "import" && mine.running ? { done: mine.files_done ?? 0, total: mine.files ?? 0, pct: importPct(mine) } : undefined,
  } : null;
  const progress = !!mine?.running;
  // Refresh the sheets now and then while grading, and when it finishes.
  const lastDone = useRef(0);
  useEffect(() => {
    if (!mine) return;
    const d = mine.done ?? 0;
    if (!mine.running || d - lastDone.current >= 100) {
      lastDone.current = mine.running ? d : 0;
      void papers.reload();
      setGridTick((x) => x + 1);
      if (!mine.running) void exam.reload();
    }
  }, [mine?.done, mine?.running]);

  const importFiles = async (files: ({ path: string } | { name: string; data_base64: string })[]) => {
    try {
      await job.startImport(examId, files, chooseAtImport ? shift : undefined);
    } catch (e) {
      toast("error", (e as Error).message);
    }
  };
  const sheetsDrop = useDropZone<HTMLDivElement>(["pdf", "png", "jpg", "jpeg", "tif", "tiff", "bmp"], (f) => { if (!progress) void importFiles(f); });
  const pick = async () => {
    if (isTauri()) {
      const paths = await pickOpenPaths(["pdf", "png", "jpg", "jpeg", "tif", "tiff", "bmp"], "Scans");
      if (paths?.length) await importFiles(paths.map((path) => ({ path })));
    } else fileRef.current?.click();
  };

  if (papers.error) return <ErrorPanel error={papers.error} onRetry={papers.reload} />;
  const shown = sortPapers(searchPapers(filter ? rows.filter((r) => r.status === filter) : rows, query), sort);
  // Sheets hidden by the filter or the search are never deleted or re-read unseen.
  const selected = new Set(shown.filter((r) => picked.has(r.id)).map((r) => r.id));
  // Columns nobody has anything in are left out.
  const serials = rows.some((r) => r.sheet_serial != null);
  const notes = rows.some((r) => r.unresolved > 0 || r.flags.length > 0 || !!r.error_message);
  const pending = rows.filter((r) => r.status === "pending").map((r) => r.id);
  const failed = rows.filter((r) => r.status === "failed").map((r) => r.id);

  const keyDone = !!xd && examStage(xd).steps[0].state === "done";
  const setUp = keyDone && rows.length > 0;
  const fold = (k: NonNullable<typeof openStep>) => setUp && openStep !== k;
  const foldPapers = setUp && !pending.length && !failed.length && !chooseAtImport;
  const bar = setUp && !openStep && foldPapers;
  const folding = (k: NonNullable<typeof openStep>) => ({ folded: fold(k), onOpen: () => setOpenStep(k), onFold: setUp ? () => setOpenStep(null) : undefined });
  const phoneButton = (label: boolean) => (
    <Button data-shortcut="scan.phone" size={label ? "md" : "sm"} variant={label ? "secondary" : "ghost"} className={label ? "" : "px-2"} title={t("mob.button")} aria-label={t("mob.button")}
      onClick={() => setPhone(true)} disabled={!!progress}><Smartphone />{label && t("mob.button")}</Button>
  );
  if (!xd || !papers.data) return exam.error ? <ErrorPanel error={exam.error} onRetry={exam.reload} /> : <PageSkeleton header={false} stats={0} />;

  return (
    <>
      {/* All set up: one line for everything above the sheets. The same tree
          either way, so a file being read is not lost when a card opens. */}
      <InBar value={bar}>
      <div className={cn("mb-4", bar ? "flex flex-wrap rounded-lg border border-border bg-surface" : cn("grid items-start gap-4 lg:grid-cols-2 xl:grid-cols-3", !setUp && "items-stretch"))}>
        {exam.data && <KeySheetCard {...folding("key")} examId={examId} versions={exam.data.version_letters} keyBy={exam.data.key_by} keyedBy={exam.data.keyed_by_version} keyed={exam.data.keyed_questions} total={exam.data.question_count} onSaved={() => { void exam.reload(); void papers.reload(); setGridTick((x) => x + 1); }} />}
        <input ref={fileRef} type="file" multiple accept=".pdf,.png,.jpg,.jpeg,.tif,.tiff,.bmp" className="hidden" onChange={async (e) => {
          const fs = [...(e.target.files ?? [])];
          e.target.value = "";
          if (fs.length) await importFiles(await Promise.all(fs.map(async (f) => ({ name: f.name, data_base64: await fileToBase64(f) }))));
        }} />
        {foldPapers ? (
          <StepStrip ref={sheetsDrop.ref} title={t("grid.papersN", { n: rows.length })} overlay={<DropHint over={sheetsDrop.over} label={t("drop.sheets")} />}>
            <Button size="sm" className="shrink-0" data-shortcut="scan.import" onClick={pick} disabled={!!progress}><FileUp />{t("strip.importMore")}</Button>
            {phoneButton(false)}
          </StepStrip>
        ) : (
        <Card ref={sheetsDrop.ref} className="relative flex flex-col gap-3 p-5">
          <DropHint over={sheetsDrop.over} label={t("drop.sheets")} />
          <div className="flex items-start gap-3">
            <span className="flex size-10 shrink-0 items-center justify-center rounded-2xl bg-accent-soft text-accent-strong"><Users className="size-5" /></span>
            <div className="min-w-0 flex-1">
              <div className="text-base font-semibold">{t("grid.step2")}</div>
              <p className="text-xs text-muted">{t("grid.step2Hint")}</p>
            </div>
            {rows.length > 0 && <Badge tone="accent">{t("grid.papersN", { n: rows.length })}</Badge>}
          </div>
          <div className="flex flex-wrap items-center gap-2">
          {chooseAtImport && (
            <div className="flex w-full items-center gap-2 text-sm">
              <span className="text-muted">{xd?.key_by === "shift" ? t("grp.importShift") : t("grp.importForm")}</span>
              <Segmented value={shift} onChange={setShift} options={exam.data!.version_letters.map((v) => ({ value: v, label: xd?.key_by === "shift" ? groupLabel("shift", v, t) : t("grid.form", { v }) }))} />
            </div>
          )}
          <Button data-shortcut="scan.import" data-hint="alt" variant={keyDone && !rows.length ? "primary" : "secondary"} size="lg" onClick={pick} disabled={!!progress}><FileUp />{t("sc.import")}</Button>
          <Hint id="alt" title="hint.alt.t" text="hint.alt.b" delay={1500} />
          {phoneButton(true)}
          {pending.length > 0 && <Button data-shortcut="scan.processAll" onClick={() => process(pending)} disabled={!!progress}><Play />{t("sc.processAll", { n: pending.length })}</Button>}
          {failed.length > 0 && <Button data-shortcut="scan.retry" onClick={() => process(failed)} disabled={!!progress}><RotateCcw />{t("sc.retryFailed", { n: failed.length })}</Button>}
          </div>
          {exam.data && exam.data.keyed_questions === 0 && (
            <p className="flex items-center gap-2 text-xs text-warning"><AlertTriangle className="size-4" />{t("sc.noKey")}</p>
          )}
        </Card>
        )}
        {exam.data && <ExamStudentsCard {...folding("list")} examId={examId} enrolled={exam.data.enrolled ?? 0} onChanged={() => { void exam.reload(); void papers.reload(); setGridTick((x) => x + 1); }} />}
        {exam.data && <GradeBar exam={exam.data} rows={rows} busy={progress} onGraded={() => { void exam.reload(); void papers.reload(); setGridTick((x) => x + 1); }} />}
      </div>
      </InBar>
      <SmartBanners examId={examId} rows={rows} onRemove={removePapers} onChanged={() => { void papers.reload(); setGridTick((x) => x + 1); }} />
      <LearnedCard examId={examId} tick={gridTick} busy={progress} onReread={(ids) => void process(ids)} />
      {run && <LiveRun run={run} onStop={job.cancel} onClose={job.dismiss} onReview={() => { job.dismiss(); setView("grid"); }} />}
      {rows.length > 0 ? (
        <div className="mb-3 flex flex-wrap items-center gap-2">
          <Segmented value={view} onChange={setView} options={[{ value: "grid", label: t("grid.viewGrid") }, { value: "list", label: t("grid.viewList") }]} />
          {view === "grid" && <span className="ms-2 text-xs text-muted max-xl:hidden">{t("grid.hint")}</span>}
          <div className="ms-auto flex flex-wrap items-center gap-2">
            <Input type="search" data-shortcut="scan.search" className="w-60" dir="auto" aria-label={t("pp.search")} placeholder={t("pp.search")} value={query} onChange={(e) => setQuery(e.target.value)} />
            <Select className="w-44" aria-label={t("pp.sort")} value={sort} onChange={(e) => setSort(e.target.value as PaperSort)}>
              <option value="scan">{t("pp.sort.scan")}</option>
              <option value="name">{t("pp.sort.name")}</option>
              {rows.some((r) => r.score != null) && <><option value="high">{t("pp.sort.high")}</option><option value="low">{t("pp.sort.low")}</option></>}
            </Select>
          </div>
        </div>
      ) : <p className="text-xs text-muted">{t("sc.importHint")}</p>}
      {view === "grid" ? (
        <AnswerGrid examId={examId} refreshKey={gridTick} query={query} sort={sort} onClearQuery={() => setQuery("")} onChanged={() => { void papers.reload(); }} onRemove={(id) => removePapers([id])} hidden={undo.hidden as Set<number>} />
      ) : (
      <Card>
        <div className="flex flex-wrap gap-1 border-b border-border px-3 py-2">
          {(["", "needs_review", "failed", "processed", "approved", "pending"] as const).map((s) => (
            <button key={s} type="button" onClick={() => setFilter(s)} className={cn("rounded-full px-3 py-1 text-xs", filter === s ? "bg-accent-soft font-medium text-accent-strong" : "text-muted hover:bg-surface-2")}>
              {s ? t(statusKey({ status: s, score: xd.graded_at ? 0 : null })) : t("sc.filter.all")} <span className="tabular">{s ? counts[s] ?? 0 : rows.length}</span>
            </button>
          ))}
        </div>
        {papers.loading && !papers.data ? <TableSkeleton rows={6} cols={5} /> : !shown.length ? (
          rows.length ? <EmptyState icon={<ScanLine />} title={t(query ? "pp.noMatch" : "pp.noneHere")} action={<Button onClick={() => { setQuery(""); setFilter(""); }}>{t("pp.showAll")}</Button>} />
            : <EmptyState icon={<ScanLine />} title={t("sc.empty")} tip={t("es.rs.tip")} />
        ) : (
          <div ref={listRef} className="max-h-[calc(100vh-330px)] overflow-auto">
            <table className="w-full text-sm">
              <thead className="sticky top-0 z-10 bg-surface-2 text-xs text-muted">
                <tr>
                  <th className="w-8 px-3 py-2"><Checkbox aria-label="all" checked={shown.length > 0 && selected.size === shown.length} indeterminate={selected.size > 0 && selected.size < shown.length} onChange={(v) => setSelected(v ? new Set(shown.map((r) => r.id)) : new Set())} /></th>
                  {["sc.student", "pp.status", "sc.score", serials && "sc.serial", notes && "sc.flags"].map((k) => k && <th key={k} className="px-3 py-2 text-start font-medium">{t(k as TKey)}</th>)}
                  <th />
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                <VirtualRows items={shown} scrollRef={listRef} colSpan={5 + (serials ? 1 : 0) + (notes ? 1 : 0)} estimate={58}>
                  {(p) => <PaperLine key={p.id} p={p} serials={serials} notes={notes} examId={examId} checked={selected.has(p.id)} onCheck={(v) => setOne(p.id, v)} onRemove={() => removePapers([p.id])}
                    onDragStart={() => { const v = !selected.has(p.id); drag.current = v; setOne(p.id, v); }} onDragOver={() => { if (drag.current != null) setOne(p.id, drag.current); }}
                    onMenu={(e) => menu(e, [
                      { heading: p.full_name ?? p.file_name },
                      { label: t("sc.review"), icon: ScanLine, disabled: p.status === "pending" || p.status === "failed", onClick: () => navigate(`/scan/${examId}/review/${p.id}`) },
                      { label: t("cm.reprocess"), icon: RotateCcw, onClick: () => void process([p.id]) },
                      { label: t(selected.has(p.id) ? "cm.unselect" : "cm.select"), icon: Check, onClick: () => setOne(p.id, !selected.has(p.id)) },
                      { separator: true },
                      { label: t("common.delete"), icon: Trash2, danger: true, onClick: () => removePapers([p.id]) },
                    ])} />}
                </VirtualRows>
              </tbody>
            </table>
          </div>
        )}
      </Card>
      )}
      {phone && <MobileScanDialog examId={examId} onClose={() => { setPhone(false); void papers.reload(); setGridTick((x) => x + 1); }}
        onRead={(ids) => { setPhone(false); void papers.reload(); void process(ids); }} />}
      {view === "list" && selected.size > 0 && (
        <SelectionBar count={selected.size} lift={navPrefs.position === "bottom"} onClear={() => setSelected(new Set())} actions={[
          { label: t("cm.reprocess"), icon: RotateCcw, onClick: () => { const ids = [...selected]; setSelected(new Set()); void process(ids); } },
          { label: t("common.delete"), icon: Trash2, danger: true, onClick: () => removePapers([...selected]) },
        ]} />
      )}
    </>
  );
}

function PaperLine({ p, serials, notes, examId, checked, onCheck, onRemove, onDragStart, onDragOver, onMenu }: { serials: boolean; notes: boolean; onRemove: () => void; p: PaperRow; examId: number; checked: boolean; onCheck: (v: boolean) => void;
  onDragStart: () => void; onDragOver: () => void; onMenu: (e: React.MouseEvent) => void }) {
  const { t } = useI18n();
  const canReview = p.status !== "pending" && p.status !== "failed";
  return (
    <tr className={cn("transition-colors", checked ? "bg-accent-soft/70" : "hover:bg-surface-2/60")} onContextMenu={onMenu} onPointerEnter={onDragOver}>
      <td className="cursor-pointer select-none px-3 py-2" onPointerDown={(e) => { if (e.button !== 0) return; e.preventDefault(); onDragStart(); }}>
        <Checkbox aria-label={p.file_name} checked={checked} onChange={onCheck} className="pointer-events-none" /></td>
      <td className="px-3 py-2">
        <div dir="auto" className="font-medium">{p.score != null ? <StudentHover paperId={p.id} examId={examId}><span className="decoration-dotted underline-offset-4 hover:underline">{p.full_name ?? t("rs.unknownStudent")}</span></StudentHover> : p.full_name ?? t("rs.unknownStudent")}</div>
        <div className="flex gap-2 text-xs text-muted">
          {(p.student_number ?? p.student_number_read) && <span className="tabular" dir="ltr">{p.student_number ?? p.student_number_read}</span>}
          <span className="max-w-56 truncate" dir="ltr" title={p.file_name}>{p.file_name}{p.page_index ? ` · p${p.page_index + 1}` : ""}</span>
        </div></td>
      <td className="px-3 py-2"><Badge tone={STATUS_TONE[p.status]}>{t(statusKey(p))}</Badge></td>
      <td className="tabular px-3 py-2">{p.score == null ? "—" : <bdi dir="ltr">{p.score} <span className="text-muted">({p.percentage}%)</span></bdi>}</td>
      {serials && <td className="tabular px-3 py-2 text-muted">{p.sheet_serial ?? "—"}</td>}
      {notes && <td className="px-3 py-2 text-xs">
        <div className="flex flex-wrap gap-1">
          {p.unresolved > 0 && <Badge tone="warning">{p.unresolved} ?</Badge>}
          {p.flags.map((f) => <Badge key={f} tone={p.status === "failed" ? "danger" : "warning"}>{t(`flag.${f}` as TKey)}</Badge>)}
        </div>
        {p.error_message && <div className="mt-0.5 text-danger">{engineText(p.error_message)}</div>}
      </td>}
      <td className="whitespace-nowrap px-3 py-2 text-end">{canReview && <Button size="sm" variant={p.status === "needs_review" ? "primary" : "ghost"} onClick={() => navigate(`/scan/${examId}/review/${p.id}`)}>{t("sc.review")}<ChevronRight className="rtl:rotate-180" /></Button>}
        <Button size="icon" variant="ghost" className="ms-1 size-8 align-middle text-muted hover:text-danger" title={t("grid.deletePaper")} aria-label={`${t("grid.deletePaper")}: ${p.full_name ?? p.file_name}`} onClick={onRemove}><Trash2 /></Button></td>
    </tr>
  );
}

// ------------------------------------------------------------------ review
/** The sheet asks for a student, and none was found for it. */
const isUnlinked = (p: PaperRow) => !p.student_id && (p.flags.includes("student_unknown") || p.flags.includes("student_id_unreadable"));

function Review({ examId, paperId }: { examId: number; paperId: number }) {
  const { t } = useI18n();
  const confirm = useConfirm();
  const toast = useToast();
  const { data, error, reload, setData } = useAsync(() => api.scan.paper(paperId), [paperId]);
  const exam = useAsync<Exam>(() => api.exams.get(examId), [examId]);
  const sheets = useAsync(() => api.scan.list(examId), [examId, paperId]);
  const place = reviewPlace(examId, paperId, sheets.data);
  const back = reviewBack(examId);
  const open = (id?: number) => { if (id) navigate(`/scan/${examId}/review/${id}`); };
  const [edits, setEdits] = useState<Record<number, string>>({});
  const [onlyIssues, setOnlyIssues] = useState(true);
  const [focus, setFocus] = useState<number>();
  const [sid, setSid] = useState("");
  const [ver, setVer] = useState("");
  const [busy, setBusy] = useState(false);
  const [debug, setDebug] = useState<{ image: string; rotation: number; alignment_error_mm: number } | null>(null);
  const celebrate = useCelebrate();
  const readSid = data?.paper.student_number ?? data?.paper.student_number_read ?? "";
  const dirty = Object.keys(edits).length > 0 || (!!data && (sid.trim() !== readSid || ver !== (data.paper.exam_version ?? "")));
  useUnsavedGuard(dirty, t("guard.review"));
  const [zoom, setZoom] = useState(false);
  // Whose sheet can it be? Most likely someone of this exam still without one.
  const nobody = !!data && isUnlinked(data.paper);
  const waiting = useAsync<Student[]>(async () => {
    if (!nobody) return [];
    const [students, sheets] = await Promise.all([api.students.list({ exam_id: examId }), api.scan.list(examId)]);
    const has = new Set(sheets.map((p) => p.student_id));
    return students.filter((s) => !has.has(s.id));
  }, [nobody, examId, paperId]);
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if (e.ctrlKey || e.metaKey || e.altKey || (e.target as HTMLElement).closest("input, textarea")) return; // Ctrl+Z is undo
      if (e.key === "z" || e.key === "Z" || e.key === "ئ") setZoom((z) => !z);
    };
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  }, []);

  useEffect(() => {
    if (data) {
      setSid(data.paper.student_number ?? data.paper.student_number_read ?? "");
      setVer(data.paper.exam_version ?? "");
    }
  }, [data]);

  if (error) return <ErrorPanel error={error} onRetry={reload} />;
  if (!data) return <PageSkeleton header={false} stats={0} rows={10} />;
  const answers = data.answers;
  const unlinked = isUnlinked(data.paper);
  const value = (q: number) => {
    if (q in edits) return edits[q];
    const a = answers.find((x) => x.question_no === q)!;
    return a.final_answer ?? (a.flag === "ambiguous" ? null : a.detected);
  };
  const issues = answers.filter((a) => a.flag !== "ok" && a.flag !== "blank" || a.corrected || a.question_no in edits || (a.flag === "ok" && a.confidence < 0.6));
  const list = onlyIssues ? issues : answers;
  const unresolved = answers.filter((a) => a.flag === "ambiguous" && a.final_answer == null && !(a.question_no in edits)).length;

  /** False when the engine refused (the message is already on the screen). */
  const save = async (approve: boolean, student?: string): Promise<boolean> => {
    // Approving a sheet that belongs to nobody gives a score without a name.
    if (approve && unlinked && !(await confirm({ title: t("rv.noStudent"), message: t("rv.approveNoStudent"), danger: true, ok: t("rv.approveAnyway"), cancel: t("rv.pickStudent") }))) return false;
    setBusy(true);
    try {
      const sidChanged = sid.trim() !== (data.paper.student_number ?? data.paper.student_number_read ?? "");
      const d = await api.scan.review(paperId, { answers: Object.fromEntries(Object.entries(edits)), student_number: student ?? (sidChanged ? sid.trim() : undefined), approve,
        version: ver !== (data.paper.exam_version ?? "") ? ver : undefined });
      setData({ ...data, ...d, image: data.image, bubbles: data.bubbles, id_bubbles: data.id_bubbles, aligned: data.aligned, page_mm: data.page_mm });
      setEdits({});
      if (!approve) { toast("success", t("rv.saved")); void sheets.reload(); }
      else {
        toast("success", t("rv.approved"));
        const all = await api.scan.list(examId);
        const now = reviewPlace(examId, paperId, all);
        const unnamed = all.filter((p) => p.status === "approved" && !p.student_id && p.flags.includes("student_unknown")).length;
        const graded = !!exam.data?.graded_at;
        const next = now?.round ? now.next : undefined;
        navigate(next ? `/scan/${examId}/review/${next}` : back);
        // The last sheet that needed a look: a small moment, and the next step.
        if (!next && now?.round) celebrate({ title: t("rv.allDone"), subtitle: unnamed ? t("rv.allDoneUnnamed", { n: unnamed }) : t(graded ? "rv.allDoneGraded" : "rv.allDoneSub"), actions: [
          graded ? { label: t("ex.results"), to: `/results/${examId}`, primary: true }
            : { label: t("rv.gradeNow"), to: `/scan/${examId}`, press: "scan.grade", primary: true },
        ] });
      }
      return true;
    } catch (e) {
      toast("error", (e as Error).message);
      return false;
    } finally {
      setBusy(false);
    }
  };
  const toggle = (q: number, L: string) => {
    const cur = value(q) ?? "";
    setEdits((e) => ({ ...e, [q]: cur === L ? "" : cur.includes(L) && cur.length > 1 ? cur.replace(L, "") : L }));
    setFocus(q);
  };

  const [W, H] = data.page_mm ?? [210, 297];
  // Zoom lens: the page scales up around the question in focus.
  const fp = focus != null ? data.bubbles?.[String(focus)] : undefined;
  const origin = fp ? `${(100 * (fp[0][0] + fp[fp.length - 1][0]) / 2) / W}% ${(100 * fp[0][1]) / H}%` : "50% 30%";
  return (
    <div className="flex h-[calc(100vh-4rem)] flex-col">
      <div className="mb-3 flex flex-wrap items-center gap-2">
        <Button data-shortcut="review.back" variant="ghost" onClick={() => navigate(back)}><ArrowLeft className="rtl:rotate-180" />{t("rv.back")}</Button>
        <h1 className="text-lg font-semibold">{t("rv.title")} #{paperId}</h1>
        {place && place.total > 1 && (
          <div className="flex items-center gap-1">
            <Button data-shortcut="review.prev" size="icon" variant="ghost" className="size-8" disabled={!place.prev || busy} title={t("rv.prev")} aria-label={t("rv.prev")} onClick={() => open(place.prev)}><ChevronLeft className="rtl:rotate-180" /></Button>
            <span className="tabular whitespace-nowrap text-sm text-muted" aria-live="polite">{t(place.round ? "rv.left" : "rv.place", { n: place.n, total: place.total })}</span>
            <Button data-shortcut="review.next" size="icon" variant="ghost" className="size-8" disabled={!place.next || busy} title={t(place.round ? "rv.skip" : "rv.next")} aria-label={t(place.round ? "rv.skip" : "rv.next")} onClick={() => open(place.next)}><ChevronRight className="rtl:rotate-180" /></Button>
          </div>
        )}
        <Badge tone={STATUS_TONE[data.paper.status]}>{t(statusKey({ status: data.paper.status, score: data.result?.score }))}</Badge>
        {data.paper.flags.map((f) => <Badge key={f} tone="warning">{t(`flag.${f}` as TKey)}</Badge>)}
        <span className="flex-1" />
        <Button size="sm" variant={zoom ? "subtle" : "ghost"} aria-pressed={zoom} title="Z" onClick={() => setZoom((z) => !z)}>{zoom ? <ZoomOut /> : <ZoomIn />}{t("live.zoom")}</Button>
        <Button size="sm" variant="ghost" onClick={async () => { try { setDebug(await api.scan.debug(paperId)); } catch (e) { toast("error", (e as Error).message); } }}><Bug />{t("rv.debug")}</Button>
        <Button size="sm" variant="ghost" onClick={async () => {
          if (!(await confirm({ message: t("rv.keyConfirm") }))) return;
          // The key is taken from the saved answers: not saved, no key.
          if (dirty && !(await save(false))) return;
          try { await api.exams.keyFromPaper(examId, paperId); toast("success", t("ex.keySaved")); void reload(); } catch (e) { toast("error", (e as Error).message); }
        }}><KeyRound />{t("rv.useAsKey")}</Button>
        <Button onClick={() => save(false)} disabled={busy}>{t("rv.saveOnly")}</Button>
        <Button data-shortcut="review.approve" variant="primary" onClick={() => save(true)} disabled={busy || unresolved > 0} title={unresolved ? `${unresolved} ?` : undefined}><Check />{t("rv.approve")}{unresolved > 0 && ` (${unresolved})`}</Button>
      </div>
      <div className="grid min-h-0 flex-1 gap-4 lg:grid-cols-[1fr_380px]">
        <Card role="region" aria-label={t("rv.sheet")} tabIndex={0} className={cn("min-h-0 bg-canvas p-3", zoom ? "overflow-hidden" : "overflow-auto")}>
          {!data.aligned && <p className="mb-2 text-xs text-warning">{t("rv.notAligned")}</p>}
          {data.image ? (
            <div dir="ltr" className="relative mx-auto max-w-[900px] bg-white shadow"
              style={{ transform: zoom ? "scale(2.4)" : "none", transformOrigin: origin, transition: "transform 420ms var(--ease-out), transform-origin 420ms var(--ease-out)" }}>
              <img src={`data:image/jpeg;base64,${data.image}`} alt="" className="block w-full select-none" draggable={false} />
              {data.aligned && data.bubbles && (
                <svg className="absolute inset-0 size-full" viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none">
                  {answers.map((a) => {
                    const pts = data.bubbles![String(a.question_no)];
                    if (!pts) return null;
                    const v = value(a.question_no);
                    const isFocus = focus === a.question_no;
                    return pts.map(([cx, cy, r], i) => {
                      const L = LETTERS[i];
                      const marked = v != null && v.includes(L);
                      const key = a.key.includes(L);
                      const color = a.question_no in edits || a.corrected ? "#2563eb" : a.flag === "ambiguous" ? "#ea580c" : a.flag === "multiple" ? "#dc2626" : "#16a34a";
                      return (
                        <g key={`${a.question_no}-${i}`} onClick={() => toggle(a.question_no, L)} className="cursor-pointer">
                          <circle cx={cx} cy={cy} r={r + 0.6} fill="transparent" />
                          {marked && <circle key={v} className="u-pop" cx={cx} cy={cy} r={r + 0.5} fill={color} fillOpacity={0.12} stroke={color} strokeWidth={0.6} />}
                          {a.flag === "ambiguous" && v == null && a.ratios[i] > 0.15 && <circle cx={cx} cy={cy} r={r + 0.5} fill="none" stroke="#ea580c" strokeWidth={0.5} strokeDasharray="0.8 0.6" />}
                          {key && <circle cx={cx} cy={cy} r={0.55} fill="#3f8a5f" />}
                          {isFocus && i === 0 && <rect className="u-fade" x={cx - r - 1.2} y={cy - r - 1} width={(pts[pts.length - 1][0] - cx) + 2 * r + 2.4} height={2 * r + 2} fill="none" stroke="#7c3aed" strokeWidth={0.4} rx={1} />}
                        </g>
                      );
                    });
                  })}
                </svg>
              )}
            </div>
          ) : <p className="p-6 text-center text-sm text-danger">{data.image === null ? t("rv.noImage") : <Spinner />}</p>}
          <div className="mt-2 flex flex-wrap gap-3 text-xs text-muted">
            <span className="flex items-center gap-1"><i className="inline-block size-2.5 rounded-full border-2 border-[#16a34a]" />{t("rv.legend.ok")}</span>
            <span className="flex items-center gap-1"><i className="inline-block size-2.5 rounded-full border-2 border-dashed border-[#ea580c]" />{t("rv.legend.ambiguous")}</span>
            <span className="flex items-center gap-1"><i className="inline-block size-2.5 rounded-full border-2 border-[#dc2626]" />{t("rv.legend.multiple")}</span>
            <span className="flex items-center gap-1"><i className="inline-block size-1.5 rounded-full bg-[#3f8a5f]" />{t("rv.legend.key")}</span>
          </div>
        </Card>
        <Card className="flex min-h-0 flex-col">
          <div className="space-y-2 border-b border-border p-4">
            {unlinked ? (
              <>
                <div className="flex items-center gap-2 text-sm font-semibold text-warning"><AlertTriangle className="size-4 shrink-0" />{t("rv.noStudent")}</div>
                <p className="text-xs text-muted">{t("rv.noStudentHint")}</p>
                <StudentPicker initial={sid} examId={examId} suggest={waiting.data} onPick={async (n) => { await save(false, n); }} />
              </>
            ) : (
              <>
                <label htmlFor="rv-sid" className="block text-sm font-medium">{t("rv.studentId")}</label>
                <Input id="rv-sid" className="tabular" dir="ltr" inputMode="numeric" value={sid} onChange={(e) => setSid(e.target.value)} />
              </>
            )}
            <div className="text-xs text-muted">{t("rv.read")}: <span className="tabular">{data.paper.student_number_read ?? "—"}</span>{data.paper.full_name && <> · <span dir="auto" className="font-medium text-fg">{data.paper.full_name}</span></>}</div>
            <ReadNotes diag={data.paper.diagnostics} misaligned={data.paper.flags.includes("check_alignment")} hasStudent={!!data.paper.student_id} onPick={(num) => { if (unlinked) void save(false, num); else setSid(num); }} current={sid} />
            {(data.paper.version_letters?.length ?? 1) > 1 && (
              <div className="flex flex-wrap items-center gap-2 pt-1">
                <span className="text-sm font-medium">{groupTitle(data.paper.key_by, t)}</span>
                <Segmented value={ver} onChange={setVer} options={data.paper.version_letters!.map((v) => ({ value: v, label: data.paper.key_by === "version" ? v : groupLabel(data.paper.key_by, v, t) }))} />
                {!ver && <span className="text-xs text-warning">{t("flag.version_missing")}</span>}
                {data.paper.version_read && <span className="text-xs text-muted">{t("grid.versionRead", { v: data.paper.version_read })}</span>}
              </div>
            )}
            {data.result && <div className="text-sm">{t("sc.score")}: <bdi dir="ltr" className="tabular"><b>{data.result.score} / {data.result.max_score}</b> · {data.result.percentage}%</bdi> · <span dir="auto">{data.result.grade}</span></div>}
            {exam.data && <div className="text-xs text-muted" dir="auto">{exam.data.name}</div>}
          </div>
          <div className="border-b border-border px-4 py-2"><Switch label={t("rv.onlyIssues")} checked={onlyIssues} onChange={setOnlyIssues} /></div>
          {!list.length && (
            <div className="flex flex-1 flex-col items-center justify-center gap-2 p-6 text-center">
              <span className="flex size-10 items-center justify-center rounded-full bg-success-soft text-success"><Check className="size-5" /></span>
              <div className="text-sm font-semibold">{t("rv.noIssues")}</div>
              <p className="max-w-64 text-xs text-muted">{t(unlinked ? "rv.noIssuesNoStudent" : "rv.noIssuesHint")}</p>
              <Button size="sm" className="mt-1" onClick={() => setOnlyIssues(false)}>{t("rv.showAll")}</Button>
            </div>
          )}
          <ul className={cn("min-h-0 flex-1 divide-y divide-border overflow-auto", !list.length && "hidden")}>
            {list.map((a) => {
              const v = value(a.question_no);
              const n = data.bubbles?.[String(a.question_no)]?.length ?? a.ratios.length;
              return (
                <li key={a.question_no} className={cn("flex items-center gap-2 px-4 py-1.5", focus === a.question_no && "bg-accent-soft/50")} onMouseEnter={() => setFocus(a.question_no)}>
                  <span className="tabular w-8 text-xs font-semibold text-muted">{a.question_no}</span>
                  <div dir="ltr" className="flex gap-1">
                    {LETTERS.slice(0, n).split("").map((L, i) => (
                      <button key={L} type="button" title={`${Math.round(a.ratios[i] * 100)}%`} aria-pressed={v?.includes(L) ?? false} onClick={() => toggle(a.question_no, L)}
                        className={cn("u-press size-7 rounded-full border text-xs font-semibold transition-[background-color,border-color,color,transform] duration-200",
                          v?.includes(L) ? "border-accent bg-accent text-accent-fg" : "border-border-strong text-muted hover:border-accent",
                          a.key.includes(L) && !v?.includes(L) && "ring-1 ring-accent/60")}>
                        {L}
                      </button>
                    ))}
                  </div>
                  <span className="flex-1" />
                  {v == null ? <Badge tone="warning">?</Badge> : v === "" ? <span className="text-xs text-muted">{t("rv.blankAnswer")}</span> : null}
                  {a.flag !== "ok" && a.flag !== "blank" && <Badge tone={a.flag === "ambiguous" ? "warning" : "danger"}>{t(`rv.legend.${a.flag}` as TKey)}</Badge>}
                </li>
              );
            })}
          </ul>
        </Card>
      </div>
      <Dialog open={!!debug} onClose={() => setDebug(null)} title={t("rv.debug")} className="w-[min(94vw,960px)]">
        {debug && (
          <div className="space-y-2 text-xs">
            <div className="text-muted">{t("rv.rotation")}: {debug.rotation}° · {t("rv.alignment")}: {debug.alignment_error_mm} mm</div>
            <img src={`data:image/jpeg;base64,${debug.image}`} alt="" className="w-full" />
          </div>
        )}
      </Dialog>
    </div>
  );
}

export type { PaperDetail };

/** What the reader noticed on this sheet: a student number one digit away
 *  from a real student, a light pencil it compensated for, erasures it
 *  ignored, the same sheet scanned before. */
function ReadNotes({ diag, misaligned, hasStudent, current, onPick }: { diag: Record<string, unknown> | null; misaligned: boolean; hasStudent: boolean; current: string; onPick: (n: string) => void }) {
  const { t } = useI18n();
  if (!diag) return null;
  const alignNote = misaligned && (
    <div className="flex gap-2 rounded-lg border border-danger/30 bg-danger-soft px-3 py-2 text-xs text-danger">
      <AlertTriangle className="mt-0.5 size-4 shrink-0" /><span>{t("rv.checkAlignment")}</span>
    </div>
  );
  const sug = diag.id_suggestion as IdSuggestion | null | undefined;
  const cal = diag.calibration as { lenient?: boolean; scale?: number } | null | undefined;
  const erasures = Number(diag.erasures ?? 0);
  const dup = diag.duplicate_of as number | undefined;
  return (
    <div className="space-y-1.5">
      {alignNote}
      {sug && !hasStudent && current !== sug.student_number && (
        <button type="button" onClick={() => onPick(sug.student_number)}
          className="u-pop flex w-full items-center gap-2 rounded-lg border border-accent/40 bg-accent-soft px-3 py-2 text-start text-xs text-accent-strong hover:bg-accent/15">
          <Sparkles className="size-4 shrink-0" />
          <span className="flex-1">{t(sug.reason === "one_digit" ? "sug.oneDigit" : "sug.unreadable")} <b dir="auto">{sug.full_name}</b> <span className="tabular opacity-80" dir="ltr">({sug.student_number})</span></span>
          <span className="rounded-md bg-accent px-2 py-0.5 text-xs font-semibold text-accent-fg">{t("sug.use")}</span>
        </button>
      )}
      {dup && <div className="flex items-center gap-2 text-xs text-warning"><Copy className="size-3.5" />{t("dup.scanOf", { id: dup })}</div>}
      {cal && (cal.lenient || (cal.scale ?? 1) > 1) && <div className="flex items-center gap-2 text-xs text-muted"><Pencil className="size-3.5" />{t("cal.light")}</div>}
      {erasures > 0 && <div className="flex items-center gap-2 text-xs text-muted"><Eraser className="size-3.5" />{t("cal.erasures", { n: erasures })}</div>}
    </div>
  );
}

/** Things the reader found across the exam that one click can settle. */
function SmartBanners({ examId, rows, onRemove, onChanged }: { examId: number; rows: PaperRow[]; onRemove: (ids: number[]) => void; onChanged: () => void }) {
  const { t } = useI18n();
  const toast = useToast();
  const [busy, setBusy] = useState(false);
  const sug = rows.filter((r) => !r.student_id && r.suggestion_number);
  const dups = rows.filter((r) => r.flags.includes("duplicate_scan"));
  if (!sug.length && !dups.length) return null;
  return (
    <div className="mb-4 grid gap-3 lg:grid-cols-2">
      {sug.length > 0 && (
        <div className="u-fade-up flex flex-col gap-2 rounded-lg border border-accent/35 bg-accent-soft/60 p-4">
          <div className="flex items-center gap-2 text-sm font-semibold text-accent-strong"><Sparkles className="size-4" />{t("sug.banner", { n: sug.length })}</div>
          <ul className="space-y-1 text-xs">
            {sug.slice(0, 3).map((r) => (
              <li key={r.id} className="flex items-center gap-2">
                <span className="tabular text-muted line-through decoration-danger/60" dir="ltr">{r.student_number_read}</span>
                <span aria-hidden className="text-muted">←</span>
                <span className="tabular font-medium" dir="ltr">{r.suggestion_number}</span>
                <span dir="auto">{r.suggestion_name}</span>
              </li>
            ))}
            {sug.length > 3 && <li className="text-muted">{t("sug.more", { n: sug.length - 3 })}</li>}
          </ul>
          <Button size="sm" variant="primary" className="self-start" disabled={busy} onClick={async () => {
            setBusy(true);
            try { const r = await api.scan.acceptSuggestions(examId); toast("success", t("sug.accepted", { n: r.accepted })); onChanged(); }
            catch (e) { toast("error", (e as Error).message); } finally { setBusy(false); }
          }}>{busy ? <Spinner /> : <Check />}{t("sug.acceptAll")}</Button>
        </div>
      )}
      {dups.length > 0 && (
        <div className="u-fade-up flex flex-col gap-2 rounded-lg border border-warning/40 bg-warning-soft p-4">
          <div className="flex items-center gap-2 text-sm font-semibold"><Copy className="size-4 text-warning" />{t("dup.banner", { n: dups.length })}</div>
          <p className="text-xs text-muted">{t("dup.body")}</p>
          <Button size="sm" className="self-start" onClick={() => onRemove(dups.map((d) => d.id))}><Trash2 />{t("dup.remove", { n: dups.length })}</Button>
        </div>
      )}
    </div>
  );
}

/** The exam learns its mark threshold from the reviewer's decisions. */
function LearnedCard({ examId, tick, busy, onReread }: { examId: number; tick: number; busy: boolean; onReread: (ids: number[]) => void }) {
  const { t } = useI18n();
  const [d, setD] = useState<Learned | null>(null);
  useEffect(() => { api.omr.learned(examId).then(setD).catch(() => {}); }, [examId, tick]);
  if (!d || !d.samples) return null;
  const learning = !d.filled_threshold;
  const pct = Math.min(100, Math.round((100 * d.samples) / d.needed));
  return (
    <div className="u-fade-up mb-4 flex flex-wrap items-center gap-4 rounded-lg border border-border bg-surface px-4 py-3">
      <span className="relative flex size-10 items-center justify-center rounded-full bg-accent-soft text-accent-strong">
        <Brain className={cn("size-5", learning && "animate-pulse")} />
        {learning && (
          <svg viewBox="0 0 40 40" className="absolute inset-0 -rotate-90" aria-hidden>
            <circle cx="20" cy="20" r="18" fill="none" stroke="var(--accent)" strokeWidth="2.5" strokeLinecap="round"
              strokeDasharray={113} strokeDashoffset={113 * (1 - pct / 100)} style={{ transition: "stroke-dashoffset .6s" }} />
          </svg>
        )}
      </span>
      <div className="min-w-0 flex-1">
        <div className="text-sm font-semibold">{t(learning ? "learn.learning" : d.active ? "learn.active" : "learn.off")}</div>
        <p className="text-xs text-muted">
          {learning ? t("learn.progress", { n: d.samples, m: d.needed })
            : t("learn.body", { from: d.base.filled_threshold.toFixed(2), to: d.filled_threshold!.toFixed(2) })}
        </p>
      </div>
      {!learning && (
        <>
          <Switch label={t("learn.use")} checked={d.active} onChange={(v) => void api.omr.setLearned(examId, v).then(setD)} />
          {d.active && d.to_reread > 0 && (
            <Button size="sm" disabled={busy} onClick={() => void api.scan.list(examId, "needs_review").then((l) => onReread(l.map((p) => p.id)))}>
              <RotateCcw />{t("learn.reread", { n: d.to_reread })}
            </Button>
          )}
        </>
      )}
    </div>
  );
}
