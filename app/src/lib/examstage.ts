/** Where an exam stands: key → sheets read → checked → graded. */
import type { TKey } from "./i18n";
import type { Exam } from "./types";

export type StepState = "done" | "attention" | "open";
export interface ExamStage {
  steps: { key: TKey; state: StepState }[];
  /** The one thing to do next. */
  next: { label: TKey; n?: number; to: string; finished?: boolean };
}

export function examStage(e: Exam): ExamStage {
  const total = e.question_count;
  const keyed = e.version_letters.map((v) => e.keyed_by_version?.[v] ?? (v === "A" ? e.keyed_questions : 0));
  const key: StepState = keyed.every((n) => n >= total) ? "done" : keyed.some((n) => n > 0) ? "attention" : "open";
  const open = e.review + e.failed;
  const read: StepState = e.papers > 0 ? "done" : "open";
  const check: StepState = !e.papers ? "open" : open ? "attention" : "done";
  const grade: StepState = e.graded_at && e.average_percentage != null ? "done" : "open";
  const scan = `/scan/${e.id}`;
  const next: ExamStage["next"] = key !== "done" ? { label: "st8.addKey", to: scan }
    : !e.papers ? { label: "st8.import", to: scan }
      : open ? { label: "st8.review", n: open, to: scan }
        : grade !== "done" ? { label: "st8.grade", to: scan }
          : { label: "ex.results", to: `/results/${e.id}`, finished: true };
  return { steps: [{ key: "st8.key", state: key }, { key: "st8.read", state: read }, { key: "st8.check", state: check }, { key: "st8.graded", state: grade }], next };
}
