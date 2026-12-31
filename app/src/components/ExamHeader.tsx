import { useEffect, type ReactNode } from "react";
import { Select } from "@/components/ui/input";
import { PageHeader } from "@/components/ui/misc";
import { useI18n } from "@/lib/i18n";
import { useNavPrefs } from "@/lib/navprefs";
import { navigate, redirect } from "@/lib/router";
import type { Exam } from "@/lib/types";

/** The top of the pages that work on one exam (scan, results, reports): the
 *  exam is the title, the page is the line under it. Opened without an exam,
 *  the page goes to the one the user had open last, never just the newest. */
export function ExamHeader({ base, title, subtitle, examId, exams, actions }: {
  base: string; title: string; subtitle: string; examId?: number; exams?: Exam[]; actions?: ReactNode;
}) {
  const { t } = useI18n();
  const { lastExam } = useNavPrefs();
  const exam = exams?.find((e) => e.id === examId);
  useEffect(() => {
    if (!exams?.length || exams.some((e) => e.id === examId)) return;
    const next = exams.find((e) => e.id === lastExam) ?? exams.find((e) => e.status !== "closed") ?? exams[0];
    redirect(`/${base}/${next.id}`);
  }, [exams, examId, base, lastExam]);
  if (exams && !exams.length) return <PageHeader title={title} subtitle={subtitle} />;
  const others = exams?.filter((e) => e.id !== examId) ?? [];
  return (
    <PageHeader
      title={exam ? <bdi>{exam.name}</bdi> : title}
      subtitle={exam ? <>{title} · {t("ex.nQuestions", { n: exam.question_count })}{exam.exam_date && <> · <bdi>{exam.exam_date}</bdi></>}</> : subtitle}
      actions={<>
        {actions}
        {others.length > 0 && (
          <Select aria-label={t("exam.switch")} className="w-44" value="" onChange={(e) => { if (e.target.value) navigate(`/${base}/${e.target.value}`); }}>
            <option value="" disabled>{t("exam.switch")}</option>
            {others.map((e) => <option key={e.id} value={e.id}>{e.name}{e.exam_date ? ` · ${e.exam_date}` : ""}</option>)}
          </Select>
        )}
      </>}
    />
  );
}
