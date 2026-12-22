import { Check } from "lucide-react";
import { useI18n, type TKey } from "@/lib/i18n";
import type { ExamStage } from "@/lib/examstage";
import { cn } from "@/lib/utils";

/** An exam's four steps drawn like a row of answer bubbles: shaded when the
 *  step is done, amber when it waits for the user, empty when not started. */
export function ExamSteps({ steps }: { steps: ExamStage["steps"] }) {
  const { t } = useI18n();
  return (
    <ol className="flex items-start">
      {steps.map((s, i) => (
        <li key={s.key} className="relative flex w-[74px] flex-col items-center gap-1" title={`${t(s.key)}: ${t(`st8.${s.state}` as TKey)}`}>
          {i > 0 && <span aria-hidden className={cn("absolute end-1/2 top-[9px] me-[14px] h-px w-[46px]", s.state === "open" ? "bg-border-strong" : "bg-accent")} />}
          <span className={cn("flex size-[19px] items-center justify-center rounded-full border-[1.5px]",
            s.state === "done" ? "border-accent bg-accent text-accent-fg" : s.state === "attention" ? "border-warning bg-warning-soft text-warning" : "border-border-strong bg-surface")}>
            {s.state === "done" ? <Check className="size-3" strokeWidth={3} aria-hidden /> : s.state === "attention" ? <span className="text-[11px] font-bold leading-none" aria-hidden>!</span> : null}
          </span>
          <span className={cn("text-[11.5px] leading-4", s.state === "attention" ? "font-medium text-warning" : s.state === "done" ? "text-fg" : "text-muted")}>{t(s.key)}</span>
          <span className="sr-only">{t(`st8.${s.state}` as TKey)}</span>
        </li>
      ))}
    </ol>
  );
}
