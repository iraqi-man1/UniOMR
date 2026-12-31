import { useCallback } from "react";
import { useConfirm } from "@/components/ui/confirm";
import { useToast } from "@/components/ui/toast";
import { api } from "./engine";
import { useI18n } from "./i18n";
import { useUndo } from "./undo";

/** Empty an answer key (of one form or group) after asking; can be undone. */
export function useClearKey(examId: number, onDone: () => void) {
  const { t } = useI18n();
  const confirm = useConfirm();
  const toast = useToast();
  const record = useUndo();
  return useCallback(async (version: string, label?: string) => {
    if (!(await confirm({ title: label ? `${t("ex.clearKey")} — ${label}` : t("ex.clearKey"), message: t("ex.clearKeyConfirm"), danger: true, ok: t("ex.clearKey") }))) return;
    try {
      const { questions } = await api.exams.getKey(examId, version);
      const before = Object.fromEntries(questions.map((q) => [String(q.question), { correct: q.correct, marks: q.marks, policy: q.policy ?? "normal" as const }]));
      await api.exams.setKey(examId, Object.fromEntries(questions.map((q) => [String(q.question), { correct: "", marks: q.marks, policy: "normal" as const }])), version);
      record(t("ex.keyCleared"), async () => { await api.exams.setKey(examId, before, version); onDone(); });
      onDone();
    } catch (e) {
      toast("error", (e as Error).message);
    }
  }, [confirm, examId, onDone, record, t, toast]);
}
