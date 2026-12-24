import {
  ChevronLeft, ChevronRight, ClipboardPaste, FileDown, FileSpreadsheet, IdCard, Pencil, Plus, Printer, Search, Trash2, TriangleAlert, Upload, X,
} from "lucide-react";
import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { Button } from "@/components/ui/button";
import { Checkbox, RadioDot } from "@/components/ui/check";
import { useConfirm } from "@/components/ui/confirm";
import { Dialog } from "@/components/ui/dialog";
import { Input, NumberInput, Select, Textarea } from "@/components/ui/input";
import { Badge, Field, Spinner, Switch } from "@/components/ui/misc";
import { useToast } from "@/components/ui/toast";
import { VirtualRows } from "@/components/ui/virtual";
import { PrintVersionPicker } from "@/components/PrintVersion";
import { DropHint, useDropZone, type DroppedFile } from "@/lib/drop";
import { api, EngineError, fileToBase64, saveGenerated, type RosterSource } from "@/lib/engine";
import { useI18n } from "@/lib/i18n";
import type { Design, ExportResult, RosterImport, Student } from "@/lib/types";
import { cn } from "@/lib/utils";

const LIST_FILES = ["xlsx", "xlsm", "csv", "txt"];
const plain = (s: string) => s.normalize("NFKC").toLowerCase().replace(/[\u064b-\u0652\u0640]/g, "").replace(/[أإآ]/g, "ا").replace(/ى/g, "ي").replace(/ة/g, "ه");

/** Where a personal sheet can carry its student: what the design has for it. */
export function personalState(design: Design) {
  const grid = design.blocks.find((b) => b.type === "id_grid" && b.kind === "student_id");
  const fields = new Set(design.blocks.flatMap((b) => (b.type === "info_field" ? [b.key as string] : [])));
  const card = design.blocks.some((b) => b.type === "student_card");
  return {
    digits: grid?.type === "id_grid" ? grid.digits : 0, gridId: grid?.id, qr: design.blocks.some((b) => b.type === "qr"),
    card, name: card || fields.has("student_name"), seat: card || fields.has("seat"),
  };
}

export function StudentsPanel({ templateId, design, students, onStudents, current, onCurrent, picked, onPicked, onToggle, onDigits, onPrint, canPrint }: {
  templateId: number; design: Design; students: Student[]; onStudents: (s: Student[]) => void;
  current?: number; onCurrent: (id?: number) => void; picked: Set<number>; onPicked: (s: Set<number>) => void;
  onToggle: (el: string, on: boolean) => void; onDigits: (n: number) => void; onPrint: () => void; canPrint: boolean;
}) {
  const { t } = useI18n();
  const toast = useToast();
  const confirm = useConfirm();
  const [q, setQ] = useState("");
  const [source, setSource] = useState<RosterSource | "paste">();
  const [editing, setEditing] = useState<Partial<Student>>();
  const input = useRef<HTMLInputElement>(null);
  const scroll = useRef<HTMLDivElement>(null);
  const drop = useDropZone<HTMLDivElement>(LIST_FILES, (f: DroppedFile[]) => {
    if (f[0]) setSource("path" in f[0] ? { path: f[0].path } : { filename: f[0].name, data_base64: f[0].data_base64 });
  });
  const st = personalState(design);
  const longest = students.reduce((m, s) => Math.max(m, s.student_number.length), 0);
  const shown = useMemo(() => {
    const words = plain(q).split(/\s+/).filter(Boolean);
    return words.length ? students.filter((s) => { const h = plain(`${s.full_name} ${s.student_number} ${s.department} ${s.stage} ${s.section}`); return words.every((w) => h.includes(w)); }) : students;
  }, [students, q]);
  const shownPicked = shown.filter((s) => picked.has(s.id)).length;
  const remove = async (ids?: number[]) => {
    const n = ids?.length ?? students.length;
    if (!(await confirm({ message: t("ros.removeConfirm", { n }), danger: true, ok: t("ros.remove") }))) return;
    try {
      const r = await api.roster.remove(templateId, ids);
      onStudents(r.students);
      onPicked(new Set());
      if (current && !r.students.some((s) => s.id === current)) onCurrent(undefined);
    } catch (e) { toast("error", (e as Error).message); }
  };
  const pickShown = (on: boolean) => {
    const next = new Set(picked);
    for (const s of shown) if (on) next.add(s.id); else next.delete(s.id);
    onPicked(next);
  };
  return (
    <div ref={drop.ref} className="relative flex h-full min-h-0 flex-col">
      <DropHint over={drop.over} label={t("drop.list")} />
      <input ref={input} type="file" accept={LIST_FILES.map((e) => `.${e}`).join(",")} className="hidden" onChange={async (e) => {
        const f = e.target.files?.[0];
        e.target.value = "";
        if (f) setSource({ filename: f.name, data_base64: await fileToBase64(f) });
      }} />
      {!students.length ? (
        <div className="flex flex-col gap-4 p-5">
          <span className="flex size-11 items-center justify-center rounded-lg bg-accent-soft text-accent-strong"><IdCard className="size-6" /></span>
          <div>
            <h2 className="text-base font-semibold">{t("ros.emptyTitle")}</h2>
            <p className="mt-1 text-sm leading-relaxed text-muted">{t("ros.emptyBody")}</p>
          </div>
          <div className="flex flex-col gap-2">
            <Button variant="primary" onClick={() => input.current?.click()}><Upload />{t("ros.import")}</Button>
            <Button onClick={() => setSource("paste")}><ClipboardPaste />{t("ros.paste")}</Button>
            <Button variant="ghost" onClick={() => setEditing({})}><Plus />{t("ros.addOne")}</Button>
          </div>
          <p className="text-xs leading-relaxed text-muted">{t("ros.format")}</p>
        </div>
      ) : (
        <>
          <div className="space-y-3 border-b border-border p-3">
            <div className="flex items-center gap-1">
              <span className="flex-1 text-sm font-semibold">{t("ros.count", { n: students.length })}</span>
              <Button size="icon" variant="ghost" title={t("ros.import")} aria-label={t("ros.import")} onClick={() => input.current?.click()}><FileSpreadsheet /></Button>
              <Button size="icon" variant="ghost" title={t("ros.paste")} aria-label={t("ros.paste")} onClick={() => setSource("paste")}><ClipboardPaste /></Button>
              <Button size="icon" variant="ghost" title={t("ros.addOne")} aria-label={t("ros.addOne")} onClick={() => setEditing({})}><Plus /></Button>
              <Button size="icon" variant="ghost" title={t("ros.clear")} aria-label={t("ros.clear")} onClick={() => remove()}><Trash2 /></Button>
            </div>
            {!st.digits && !st.qr && <Fix text={t("ros.noCode")} action={t("ros.addGrid")} onFix={() => onToggle("student_id", true)} />}
            {st.digits > 0 && longest > st.digits && <Fix text={t("ros.tooLong", { n: longest, d: st.digits })} action={t("ros.widen", { n: longest })} onFix={() => onDigits(longest)} />}
            {!st.name && <Fix text={t("ros.noName")} action={t("ros.addCard")} onFix={() => onToggle("student_card", true)} />}
            <Switch label={t("sd.el.student_card")} checked={st.card} onChange={(v) => onToggle("student_card", v)} />
            <div className="relative">
              <Search aria-hidden className="pointer-events-none absolute start-2.5 top-1/2 size-4 -translate-y-1/2 text-muted" />
              <Input dir="auto" className="ps-8" placeholder={t("ros.search")} aria-label={t("ros.search")} value={q} onChange={(e) => setQ(e.target.value)} />
            </div>
            <div className="flex items-center gap-2 text-xs text-muted">
              <Checkbox checked={!!shown.length && shownPicked === shown.length} indeterminate={shownPicked > 0 && shownPicked < shown.length} onChange={pickShown} aria-label={t("ros.pickAll")} />
              <span className="flex-1">{picked.size ? t("ros.picked", { n: picked.size }) : t("ros.pickHint")}</span>
              {picked.size > 0 && <button type="button" className="text-danger hover:underline" onClick={() => remove([...picked])}>{t("ros.remove")}</button>}
            </div>
          </div>
          <div ref={scroll} className="min-h-0 flex-1 overflow-y-auto">
            {!shown.length && <p className="px-4 py-6 text-center text-sm text-muted">{t("ros.none")}</p>}
            <table className="w-full table-fixed text-sm">
              <colgroup><col className="w-10" /><col /><col className="w-11" /></colgroup>
              <tbody>
                <VirtualRows items={shown} scrollRef={scroll} colSpan={3} estimate={48}>
                  {(s) => (
                    <tr key={s.id} aria-selected={current === s.id} className={cn("group border-b border-border", current === s.id ? "bg-accent-soft" : "hover:bg-surface-2")}>
                      <td className="w-10 ps-3"><Checkbox checked={picked.has(s.id)} aria-label={s.full_name} onChange={(v) => { const n = new Set(picked); if (v) n.add(s.id); else n.delete(s.id); onPicked(n); }} /></td>
                      <td className="p-0">
                        <button type="button" onClick={() => onCurrent(current === s.id ? undefined : s.id)} className="block w-full py-1.5 text-start">
                          <span className="block truncate font-medium" dir="auto">{s.full_name}</span>
                          <span className="flex gap-2 text-xs text-muted"><span className="tabular" dir="ltr">{s.student_number}</span><span className="truncate">{[s.stage, s.section].filter(Boolean).join(" · ")}</span></span>
                        </button>
                      </td>
                      <td className="w-10 pe-1"><Button size="icon" variant="ghost" className="opacity-0 focus-visible:opacity-100 group-hover:opacity-100" title={t("ros.edit")} aria-label={`${t("ros.edit")} ${s.full_name}`} onClick={() => setEditing(s)}><Pencil /></Button></td>
                    </tr>
                  )}
                </VirtualRows>
              </tbody>
            </table>
          </div>
          <div className="border-t border-border p-3">
            <Button variant="primary" className="w-full" disabled={!canPrint} onClick={onPrint}><Printer />{t("ros.print", { n: picked.size || students.length })}</Button>
          </div>
        </>
      )}
      {source && <ImportList templateId={templateId} source={source} onClose={() => setSource(undefined)} onDone={(s) => { onStudents(s); onCurrent(s[0]?.id); }} />}
      {editing && <EditStudent templateId={templateId} student={editing} onClose={() => setEditing(undefined)} onSaved={onStudents} />}
    </div>
  );
}

function Fix({ text, action, onFix }: { text: ReactNode; action: ReactNode; onFix: () => void }) {
  return (
    <div className="flex items-start gap-2 rounded-md bg-warning-soft p-2.5 text-xs">
      <TriangleAlert className="mt-0.5 size-4 shrink-0 text-warning" />
      <span className="flex-1 leading-relaxed">{text}</span>
      <Button size="sm" onClick={onFix}>{action}</Button>
    </div>
  );
}

/** Check a file or pasted names, then add them. */
function ImportList({ templateId, source, onClose, onDone }: { templateId: number; source: RosterSource | "paste"; onClose: () => void; onDone: (s: Student[]) => void }) {
  const { t } = useI18n();
  const toast = useToast();
  const [text, setText] = useState("");
  const [preview, setPreview] = useState<RosterImport>();
  const [error, setError] = useState<string>();
  const [busy, setBusy] = useState(false);
  const run = async (mode: "preview" | "commit") => {
    setBusy(true);
    setError(undefined);
    try {
      const r = await api.roster.import(templateId, source === "paste" ? { text } : source, mode);
      if (mode === "commit") {
        toast("success", t("ros.added", { n: r.added }));
        onDone(r.students ?? []);
        onClose();
      } else setPreview(r);
    } catch (e) {
      setPreview(undefined);
      setError((e as Error).message);
    } finally { setBusy(false); }
  };
  useEffect(() => {
    if (source !== "paste") void run("preview");
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [source]);
  const usable = preview ? preview.added + preview.already : 0;
  return (
    <Dialog open onClose={onClose} title={t(source === "paste" ? "ros.pasteTitle" : "ros.importTitle")} className="w-[min(94vw,640px)]"
      footer={<>
        <Button variant="ghost" onClick={onClose}>{t("common.cancel")}</Button>
        {source === "paste" && !preview
          ? <Button variant="primary" disabled={!text.trim() || busy} onClick={() => run("preview")}>{busy && <Spinner />}{t("ros.check")}</Button>
          : <Button variant="primary" disabled={!usable || busy} onClick={() => run("commit")}>{busy && <Spinner />}{t("ros.addN", { n: usable })}</Button>}
      </>}>
      <div className="space-y-4 text-sm">
        {source === "paste" && (
          <Field label={t("ros.pasteLabel")} htmlFor="ros-text" hint={t("ros.pasteHint")}>
            <Textarea id="ros-text" dir="auto" rows={preview ? 4 : 10} autoFocus value={text} onChange={(e) => { setText(e.target.value); setPreview(undefined); }} />
          </Field>
        )}
        {busy && !preview && <Spinner />}
        {error && <p role="alert" className="rounded-md bg-danger-soft p-3 text-danger">{error}</p>}
        {preview && (
          <>
            <div className="flex flex-wrap gap-2">
              <Badge tone="success">{t("ros.new")}: {preview.added}</Badge>
              {preview.already > 0 && <Badge>{t("ros.already")}: {preview.already}</Badge>}
              {preview.codes_made > 0 && <Badge tone="accent">{t("ros.codesMade")}: {preview.codes_made}</Badge>}
              {preview.invalid > 0 && <Badge tone="danger">{t("st.invalidRows")}: {preview.invalid}</Badge>}
            </div>
            {preview.codes_made > 0 && <p className="text-xs text-muted">{t("ros.codesHint")}</p>}
            {preview.renamed_count > 0 && (
              <div className="rounded-md bg-warning-soft p-3 text-xs">
                <p className="font-medium">{t("ros.renamed", { n: preview.renamed_count })}</p>
                <ul className="mt-1 max-h-24 overflow-auto">{preview.renamed.map((r) => <li key={r.student_number}><bdi>{r.student_number}</bdi>: <bdi>{r.from}</bdi> ← <bdi>{r.to}</bdi></li>)}</ul>
              </div>
            )}
            <div className="max-h-56 overflow-auto rounded-md border border-border">
              <table className="w-full">
                <thead className="sticky top-0 bg-surface-2 text-xs text-muted"><tr><th className="px-3 py-1.5 text-start font-medium">{t("ros.name")}</th><th className="px-3 py-1.5 text-start font-medium">{t("ros.code")}</th></tr></thead>
                <tbody className="divide-y divide-border">
                  {preview.sample.map((r, i) => <tr key={i}><td className="px-3 py-1.5" dir="auto">{r.full_name}</td><td className={cn("tabular px-3 py-1.5", r.made_code && "text-accent-strong")}><bdi>{r.student_number}</bdi></td></tr>)}
                </tbody>
              </table>
            </div>
            {preview.problems.length > 0 && (
              <ul className="max-h-28 space-y-1 overflow-auto rounded-md bg-danger-soft p-2 text-xs text-danger">
                {preview.problems.map((p) => <li key={p.row}>{t("st.row")} {p.row}: {Object.values(p.errors).join("; ")}</li>)}
              </ul>
            )}
          </>
        )}
      </div>
    </Dialog>
  );
}

function EditStudent({ templateId, student, onClose, onSaved }: { templateId: number; student: Partial<Student>; onClose: () => void; onSaved: (s: Student[]) => void }) {
  const { t } = useI18n();
  const [f, setF] = useState<Partial<Student>>(student);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const save = async () => {
    setBusy(true);
    setErrors({});
    try {
      onSaved((await api.roster.save(templateId, f)).students);
      onClose();
    } catch (e) {
      const data = e instanceof EngineError && e.code === "validation" ? (e.data as Record<string, string> | undefined) : undefined;
      setErrors(data ?? { full_name: (e as Error).message });
    } finally { setBusy(false); }
  };
  const field = (k: "full_name" | "student_number" | "department" | "stage" | "section", label: string, hint?: string, wide?: boolean) => (
    <Field label={label} htmlFor={`ros-${k}`} error={errors[k]} hint={hint} className={wide ? "sm:col-span-2" : undefined}>
      <Input id={`ros-${k}`} dir="auto" autoFocus={k === "full_name"} value={f[k] ?? ""} onChange={(e) => setF({ ...f, [k]: e.target.value })} />
    </Field>
  );
  return (
    <Dialog open onClose={onClose} title={t(student.id ? "ros.edit" : "ros.addOne")}
      footer={<><Button variant="ghost" onClick={onClose}>{t("common.cancel")}</Button><Button variant="primary" disabled={busy || !f.full_name?.trim()} onClick={save}>{busy && <Spinner />}{t("common.save")}</Button></>}>
      <form className="grid gap-3 sm:grid-cols-2" onSubmit={(e) => { e.preventDefault(); if (f.full_name?.trim()) void save(); }}>
        {field("full_name", t("ros.name"), undefined, true)}
        {field("student_number", t("ros.code"), student.id ? undefined : t("ros.codeAuto"), true)}
        {field("department", t("sd.el.field:department"))}
        {field("stage", t("sd.el.field:stage"))}
        {field("section", t("sd.el.field:section"))}
        <button type="submit" className="hidden" />
      </form>
    </Dialog>
  );
}

/** Step through the students on the page itself. */
export function StudentStepper({ students, current, onCurrent }: { students: Student[]; current: number; onCurrent: (id?: number) => void }) {
  const { t } = useI18n();
  const i = students.findIndex((s) => s.id === current);
  if (i < 0) return null;
  return (
    <div className="pointer-events-auto flex items-center gap-1 rounded-full border border-border bg-surface p-1 shadow-lg">
      <Button size="icon" variant="ghost" className="rounded-full" disabled={i === 0} aria-label={t("ros.prev")} title={t("ros.prev")} onClick={() => onCurrent(students[i - 1].id)}><ChevronLeft className="rtl:-scale-x-100" /></Button>
      <span className="max-w-56 truncate px-1 text-sm font-medium" dir="auto">{students[i].full_name}</span>
      <span className="tabular text-xs text-muted" dir="ltr">{i + 1} / {students.length}</span>
      <Button size="icon" variant="ghost" className="rounded-full" disabled={i === students.length - 1} aria-label={t("ros.next")} title={t("ros.next")} onClick={() => onCurrent(students[i + 1].id)}><ChevronRight className="rtl:-scale-x-100" /></Button>
      <Button size="icon" variant="ghost" className="rounded-full" aria-label={t("ros.blankSheet")} title={t("ros.blankSheet")} onClick={() => onCurrent(undefined)}><X /></Button>
    </div>
  );
}

export function PersonalPrintDialog({ templateId, templateName, design, students, picked, versions, onClose }: {
  templateId: number; templateName: string; design: Design; students: Student[]; picked: Set<number>; versions: string[]; onClose: () => void;
}) {
  const { t } = useI18n();
  const toast = useToast();
  const [who, setWho] = useState<"all" | "picked">(picked.size ? "picked" : "all");
  const [sort, setSort] = useState<"name" | "number" | "list">("name");
  const [seats, setSeats] = useState(false);
  const [start, setStart] = useState(1);
  const [perHall, setPerHall] = useState(0);
  const [hall, setHall] = useState("");
  const [extra, setExtra] = useState(0);
  const [numbered, setNumbered] = useState(true);
  const [version, setVersion] = useState("");
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState<ExportResult>();
  const count = who === "picked" ? picked.size : students.length;
  const run = async () => {
    setBusy(true);
    try {
      const r = await saveGenerated((o) => api.sheets.export({
        template_id: templateId, copies: 1, numbered, version, personal: true, sort, extra, ...o,
        ...(who === "picked" ? { student_ids: [...picked] } : {}), ...(seats ? { seats: { start, per_hall: perHall, hall } } : {}),
      }), `${templateName}.pdf`, "pdf", "application/pdf");
      if (r) setDone(r as ExportResult);
    } catch (e) { toast("error", (e as Error).message); } finally { setBusy(false); }
  };
  const num = (v: number, max: number, min = 0) => Math.max(min, Math.min(max, Math.round(v || 0)));
  return (
    <Dialog open onClose={onClose} title={t("ros.printTitle")} className="w-[min(94vw,560px)]"
      footer={done ? <Button variant="primary" onClick={onClose}>{t("common.close")}</Button>
        : <><Button variant="ghost" onClick={onClose}>{t("common.cancel")}</Button><Button variant="primary" disabled={busy} onClick={run}>{busy ? <Spinner /> : <FileDown />}{t("ros.makePdf", { n: count + extra })}</Button></>}>
      {done ? (
        <div className="space-y-3 text-sm">
          <p className="font-semibold text-success">{t("ros.done", { n: done.pages })}</p>
          <p dir="ltr" className="break-all text-start text-xs text-muted">{done.path}</p>
          <p className="rounded-md bg-surface-2 p-3 text-xs leading-relaxed text-muted">{t("ros.doneNext")}</p>
        </div>
      ) : (
        <div className="space-y-4 text-sm">
          {picked.size > 0 && (
            <fieldset className="grid gap-2 sm:grid-cols-2">
              <legend className="mb-2 font-medium">{t("ros.who")}</legend>
              {(["all", "picked"] as const).map((w) => (
                <label key={w} className={cn("flex cursor-pointer items-center gap-2.5 rounded-md border p-3", who === w ? "border-accent bg-accent-soft/60" : "border-border hover:bg-surface-2")}>
                  <input type="radio" name="ros-who" className="sr-only" checked={who === w} onChange={() => setWho(w)} /><RadioDot checked={who === w} />
                  {t(w === "all" ? "ros.whoAll" : "ros.whoPicked", { n: w === "all" ? students.length : picked.size })}
                </label>
              ))}
            </fieldset>
          )}
          <div className="grid grid-cols-2 gap-3">
            <Field label={t("ros.order")} htmlFor="ros-sort">
              <Select id="ros-sort" value={sort} onChange={(e) => setSort(e.target.value as typeof sort)}>
                {(["name", "number", "list"] as const).map((k) => <option key={k} value={k}>{t(`ros.order.${k}`)}</option>)}
              </Select>
            </Field>
            <Field label={t("ros.extra")} htmlFor="ros-extra"><NumberInput id="ros-extra" value={extra} min={0} max={500} step={1} onChange={(v) => setExtra(num(v, 500))} /></Field>
          </div>
          <div className="space-y-3 rounded-md border border-border p-3">
            <Switch label={t("ros.seats")} checked={seats} onChange={setSeats} />
            {seats && (
              <>
                <div className="grid grid-cols-3 gap-3">
                  <Field label={t("ros.seatStart")} htmlFor="ros-start"><NumberInput id="ros-start" value={start} min={1} max={9999} step={1} onChange={(v) => setStart(num(v, 9999, 1))} /></Field>
                  <Field label={t("ros.perHall")} htmlFor="ros-per"><NumberInput id="ros-per" value={perHall} min={0} max={5000} step={1} onChange={(v) => setPerHall(num(v, 5000))} /></Field>
                  <Field label={t("ros.hall")} htmlFor="ros-hall"><Input id="ros-hall" dir="auto" value={hall} placeholder={t("ros.hallExample")} onChange={(e) => setHall(e.target.value)} /></Field>
                </div>
                <p className="text-xs text-muted">{t("ros.perHallHint")}</p>
                {!personalState(design).seat && <p className="rounded-md bg-warning-soft p-2.5 text-xs">{t("ros.noSeatPlace")}</p>}
              </>
            )}
          </div>
          <Switch label={t("ros.serial")} checked={numbered} onChange={setNumbered} />
          <PrintVersionPicker letters={versions} value={version} onChange={setVersion} />
        </div>
      )}
    </Dialog>
  );
}
