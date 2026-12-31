import { ArrowLeft, CheckCircle2, Clock, FileSpreadsheet, FileUp, ScanLine } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { Select } from "@/components/ui/input";
import { Badge, Card, PageHeader, Spinner } from "@/components/ui/misc";
import { useToast } from "@/components/ui/toast";
import { api, fileToBase64, isTauri, pickOpenPaths, saveGenerated } from "@/lib/engine";
import { DropHint, useDropZone, type DroppedFile } from "@/lib/drop";
import { examStage } from "@/lib/examstage";
import { useI18n } from "@/lib/i18n";
import { useJob } from "@/lib/job";
import { startReviewRound } from "@/lib/papers";
import { navigate } from "@/lib/router";
import { useAsync } from "@/lib/useAsync";
import { KeySheetCard } from "./AnswerGrid";
import { useNavPrefs } from "@/lib/navprefs";
import { NoExams } from "./Scan";

const SCAN_EXT = ["pdf", "png", "jpg", "jpeg", "tif", "tiff", "bmp"];
type Queued = { examId: number; files: DroppedFile[] };

/** Grade two exams side by side: each column has its own exam, its own
 *  answer key, its own upload area and its own Excel file. The engine reads
 *  one batch at a time, so a batch dropped while the other exam is being
 *  read waits its turn and starts by itself. */
export function DualScanPage({ a, b }: { a?: number; b?: number }) {
  const { t } = useI18n();
  const toast = useToast();
  const exams = useAsync(() => api.exams.list(), []);
  const job = useJob();
  const { lastExam } = useNavPrefs();
  const [queue, setQueue] = useState<Queued[]>([]);
  const ids = [a, b] as const;
  const list = exams.data ?? [];
  // First visit: the exam last opened beside the most recent other one.
  useEffect(() => {
    if (!list.length || (a && b)) return;
    const first = a ?? (list.find((e) => e.id === lastExam) ?? list[0])?.id;
    const second = b ?? list.find((e) => e.id !== first)?.id;
    if (first) navigate(`/scan/dual/${first}${second ? `/${second}` : ""}`);
  }, [list.length, a, b]);

  // One batch at a time. `starting` covers the moment between handing a batch
  // to the engine and its first "running" answer: a second batch started then
  // would be refused and lost.
  const running = !!job.job?.running;
  const [starting, setStarting] = useState(false);
  useEffect(() => {
    if (running || starting || !queue.length) return;
    const [next, ...rest] = queue;
    setStarting(true);
    setQueue(rest);
    job.startImport(next.examId, next.files).catch((e) => toast("error", (e as Error).message)).finally(() => setStarting(false));
  }, [running, starting, queue]);

  const importFor = (examId: number, files: DroppedFile[]) => {
    if (files.length) setQueue((q) => [...q, { examId, files }]);
  };
  const pick = (slot: 0 | 1, id: number) => {
    const next = [...ids];
    next[slot] = id;
    navigate(`/scan/dual/${next[0] ?? ""}${next[1] ? `/${next[1]}` : ""}`);
  };

  return (
    <>
      <PageHeader title={t("dual.title")} subtitle={t("dual.subtitle")}
        actions={<Button variant="ghost" onClick={() => navigate(a ? `/scan/${a}` : "/scan")}><ArrowLeft className="rtl:rotate-180" />{t("dual.single")}</Button>} />
      {exams.data && !exams.data.length ? <NoExams /> : <div className="grid gap-5 xl:grid-cols-2">
        {([0, 1] as const).map((slot) => (
          <Column key={slot} slot={slot} back={`/scan/dual/${a ?? ""}${b ? `/${b}` : ""}`} examId={ids[slot]} other={ids[1 - slot]} exams={list}
            onPick={(id) => pick(slot, id)} onFiles={(f) => ids[slot] && importFor(ids[slot]!, f)}
            waiting={queue.filter((q) => q.examId === ids[slot]).length} />
        ))}
      </div>}
    </>
  );
}

function Column({ slot, back, examId, other, exams, onPick, onFiles, waiting }: {
  slot: 0 | 1; /** This page, to come back to after a review. */ back: string; examId?: number; other?: number; exams: { id: number; name: string; exam_date?: string | null }[];
  onPick: (id: number) => void; onFiles: (f: DroppedFile[]) => void; waiting: number;
}) {
  const { t, lang } = useI18n();
  const toast = useToast();
  const job = useJob();
  const exam = useAsync(() => (examId ? api.exams.get(examId) : Promise.resolve(null)), [examId]);
  const papers = useAsync(() => (examId ? api.scan.list(examId) : Promise.resolve([])), [examId]);
  const fileRef = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const mine = job.job && job.job.exam_id === examId ? job.job : null;
  // Refresh the counts while this exam is being read, and once at the end.
  const last = useRef(0);
  useEffect(() => {
    if (!mine) return;
    const d = mine.done ?? 0;
    if (!mine.running || d - last.current >= 10) { last.current = mine.running ? d : 0; void papers.reload(); if (!mine.running) void exam.reload(); }
  }, [mine?.done, mine?.running]);
  const drop = useDropZone<HTMLDivElement>(SCAN_EXT, onFiles);
  const pickFiles = async () => {
    if (isTauri()) {
      const paths = await pickOpenPaths(SCAN_EXT, "Scans");
      if (paths?.length) onFiles(paths.map((path) => ({ path })));
    } else fileRef.current?.click();
  };
  const rows = papers.data ?? [];
  const toReview = rows.filter((r) => r.status === "needs_review");
  const review = toReview.length;
  const ready = rows.filter((r) => r.status === "processed" || r.status === "approved").length;
  const x = exam.data;
  const keyed = !!x && examStage(x).steps[0].state === "done";
  // A finished key folds to one line, as on the page of one exam.
  const [keyOpen, setKeyOpen] = useState(false);
  useEffect(() => setKeyOpen(false), [examId]);
  const excel = async () => {
    if (!x) return;
    setBusy(true);
    try {
      await api.exams.grade(x.id, true);
      const r = await saveGenerated((o) => api.reports.excel({ exam_id: x.id, lang: lang === "ar" ? "ar" : "en", ...o }), `${x.name}.xlsx`, "xlsx",
        "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet");
      if (r) toast("success", t("rp.done", { file: r.file_name }));
    } catch (e) { toast("error", (e as Error).message); } finally { setBusy(false); }
  };

  return (
    <section className="flex min-w-0 flex-col gap-4">
      <div className="flex items-center gap-3">
        <span className="flex size-9 shrink-0 items-center justify-center rounded-full bg-accent text-base font-bold text-accent-fg">{slot + 1}</span>
        <Select aria-label={t("dual.exam", { n: slot + 1 })} className="min-w-0 flex-1" value={examId ?? ""} onChange={(e) => onPick(Number(e.target.value))}>
          {!examId && <option value="">—</option>}
          {exams.filter((e) => e.id !== other).map((e) => <option key={e.id} value={e.id}>{e.name}{e.exam_date ? ` · ${e.exam_date}` : ""}</option>)}
        </Select>
      </div>
      {!examId ? (
        <Card className="border-dashed p-8 text-center text-sm text-muted">{!exams.length ? <Spinner /> : t(exams.length < 2 ? "dual.needTwo" : "dual.pickHere")}</Card>
      ) : exam.error ? <Card className="p-8 text-center text-sm text-danger">{exam.error.message}</Card> : !x ? <Card className="p-8 text-center"><Spinner /></Card> : (
        <>
          <KeySheetCard folded={keyed && !keyOpen} onOpen={() => setKeyOpen(true)} onFold={keyed ? () => setKeyOpen(false) : undefined} examId={x.id} versions={x.version_letters} keyBy={x.key_by} keyedBy={x.keyed_by_version} keyed={x.keyed_questions} total={x.question_count}
            onSaved={() => { void exam.reload(); void papers.reload(); }} />
          <Card ref={drop.ref} className="relative flex flex-col gap-3 p-5">
            <DropHint over={drop.over} label={t("dual.dropFor", { name: x.name })} />
            <input ref={fileRef} type="file" multiple accept=".pdf,.png,.jpg,.jpeg,.tif,.tiff,.bmp" className="hidden" onChange={async (e) => {
              const fs = [...(e.target.files ?? [])];
              e.target.value = "";
              if (fs.length) onFiles(await Promise.all(fs.map(async (f) => ({ name: f.name, data_base64: await fileToBase64(f) }))));
            }} />
            <div className="flex items-start gap-3">
              <span className="flex size-10 shrink-0 items-center justify-center rounded-2xl bg-accent-soft text-accent-strong"><ScanLine className="size-5" /></span>
              <div className="min-w-0 flex-1">
                <div className="truncate text-base font-semibold" dir="auto">{t("dual.sheetsOf", { name: x.name })}</div>
                <p className="text-xs text-muted">{t("dual.dropHint")}</p>
              </div>
            </div>
            {!keyed && <p className="rounded-md bg-warning/15 px-3 py-2 text-xs text-warning">{t("dual.noKey")}</p>}
            <div className="flex flex-wrap gap-2 text-xs">
              <Badge tone="accent">{t("grid.papersN", { n: rows.length })}</Badge>
              {ready > 0 && <Badge tone="success"><CheckCircle2 className="size-3" />{t("dual.ready", { n: ready })}</Badge>}
              {review > 0 && <Badge tone="warning">{t("dual.review", { n: review })}</Badge>}
              {mine?.running && <Badge tone="neutral"><Spinner className="size-3" />{t("dual.reading", { done: mine.done ?? 0, total: mine.total || mine.files || 0 })}</Badge>}
              {waiting > 0 && <Badge tone="neutral"><Clock className="size-3" />{t("dual.waiting")}</Badge>}
            </div>
            <div className="flex flex-wrap gap-2">
              {review > 0 && <Button variant="primary" onClick={() => { startReviewRound(x.id, back); navigate(`/scan/${x.id}/review/${toReview[0].id}`); }}><ScanLine />{t("dual.openReview", { n: review })}</Button>}
              <Button variant={review ? "secondary" : "primary"} onClick={pickFiles}><FileUp />{t("sc.import")}</Button>
              <span className="flex-1" />
              <Button disabled={busy || !rows.length || !!mine?.running} onClick={excel}>{busy ? <Spinner /> : <FileSpreadsheet />}{t("dual.excel")}</Button>
            </div>
          </Card>
        </>
      )}
    </section>
  );
}
