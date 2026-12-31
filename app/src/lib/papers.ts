/** What the lists of scanned sheets share: the word for a sheet's state, the
 *  search and order above them, and the round of sheets being reviewed. */
import type { TKey } from "./i18n";
import type { GridRow, PaperRow } from "./types";

type AnyPaper = PaperRow | GridRow;

/** A sheet is "graded" only once it has a score; until then it is just read. */
export const statusKey = (p: { status: PaperRow["status"]; score?: number | null }): TKey =>
  (p.status === "processed" && p.score != null ? "sc.status.graded" : `sc.status.${p.status}`) as TKey;

/** Same letters for the eye, same letters for the search. */
const plain = (s: string) => s.normalize("NFKC").toLowerCase().replace(/[\u064b-\u0652\u0640]/g, "").replace(/[أإآ]/g, "ا").replace(/ى/g, "ي").replace(/ة/g, "ه")
  .replace(/[٠-٩]/g, (d) => String(d.charCodeAt(0) - 0x660));

/** Keeps the sheets whose student name, number or file has every typed word. */
export function searchPapers<T extends AnyPaper>(rows: T[], query: string): T[] {
  const words = plain(query).split(/\s+/).filter(Boolean);
  if (!words.length) return rows;
  return rows.filter((p) => {
    const text = plain([p.full_name, p.student_number, p.student_number_read, p.file_name].filter(Boolean).join(" "));
    return words.every((w) => text.includes(w));
  });
}

export type PaperSort = "scan" | "name" | "high" | "low";
/** Sheets without a name or a score go last. */
export function sortPapers<T extends AnyPaper>(rows: T[], by: PaperSort): T[] {
  if (by === "scan") return rows;
  const name = (a: T, b: T) => (a.full_name ? (b.full_name ? a.full_name.localeCompare(b.full_name, "ar") : -1) : b.full_name ? 1 : 0);
  if (by === "name") return [...rows].sort((a, b) => name(a, b) || a.id - b.id);
  const s = by === "high" ? -1 : 1;
  return [...rows].sort((a, b) => (a.score == null ? (b.score == null ? 0 : 1) : b.score == null ? -1 : s * (a.score - b.score)) || name(a, b) || a.id - b.id);
}

// ------------------------------------------------------------ review round

/** The sheets that needed a look since the review was opened. A finished one
 *  stays in the round, so "3 of 12 left" counts down and "previous" goes back
 *  to it. The round ends when the sheets' page is open again. */
let round: { exam: number; ids: Set<number>; back: string; rows: PaperRow[] } | null = null;

export function endReviewRound() { round = null; }
/** `back`: the page to return to, when it is not the exam's own scan page. */
export function startReviewRound(exam: number, back: string) { round = { exam, ids: new Set(), back, rows: [] }; }
export const reviewBack = (exam: number) => (round?.exam === exam ? round.back : `/scan/${exam}`);

export interface ReviewPlace {
  /** Part of the round of sheets that need a look (else: any opened sheet). */
  round: boolean;
  /** In the round: how many still need a look. Else: this sheet's place. */
  n: number; total: number;
  prev?: number;
  /** In the round: the next one that still needs a look. */
  next?: number;
}
/** Where a sheet stands in the round. Without `rows` (still loading) the ones
 *  of the sheet before it are used, so the counter doesn't blink. */
export function reviewPlace(exam: number, paper: number, rows?: PaperRow[]): ReviewPlace | null {
  if (round?.exam !== exam) startReviewRound(exam, `/scan/${exam}`);
  const r = round!;
  if (rows) r.rows = rows;
  for (const p of r.rows) if (p.status === "needs_review") r.ids.add(p.id);
  const inRound = r.ids.has(paper);
  const list = r.rows.filter((p) => (inRound ? r.ids.has(p.id) : p.status !== "pending" && p.status !== "failed"));
  const i = list.findIndex((p) => p.id === paper);
  if (i < 0) return null;
  if (!inRound) return { round: false, n: i + 1, total: list.length, prev: list[i - 1]?.id, next: list[i + 1]?.id };
  const open = (p: PaperRow) => p.status === "needs_review" && p.id !== paper;
  return {
    round: true, n: list.filter((p) => p.status === "needs_review").length, total: list.length, prev: list[i - 1]?.id,
    next: (list.slice(i + 1).find(open) ?? list.slice(0, i).find(open))?.id,
  };
}
