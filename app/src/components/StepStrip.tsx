import { Check, ChevronUp } from "lucide-react";
import type { ReactNode, Ref } from "react";
import { useI18n } from "@/lib/i18n";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/misc";
import { cn } from "@/lib/utils";

/** A finished set-up step on one line: what is there, and the one or two
 *  things still worth doing with it. "Change" opens the full card again. */
export function StepStrip({ ref, title, done = true, onOpen, children, overlay }: {
  ref?: Ref<HTMLDivElement>; title: ReactNode; done?: boolean; onOpen?: () => void; children?: ReactNode; overlay?: ReactNode;
}) {
  const { t } = useI18n();
  return (
    <Card ref={ref} className="relative flex min-h-14 items-center gap-2.5 px-3.5 py-2">
      {overlay}
      <span aria-hidden className={cn("flex size-[19px] shrink-0 items-center justify-center rounded-full border-[1.5px]", done ? "border-accent bg-accent text-accent-fg" : "border-border-strong")}>
        {done && <Check className="size-3" strokeWidth={3} />}
      </span>
      <span className="min-w-0 flex-1 truncate text-sm font-semibold">{title}</span>
      {children}
      {onOpen && <Button size="sm" variant="ghost" className="shrink-0 px-2 text-muted" aria-expanded={false} onClick={onOpen}>{t("strip.change")}</Button>}
    </Card>
  );
}

/** Folds an opened card back to its line. Takes the focus, since the button
 *  that opened the card is gone. */
export function FoldButton({ onClick }: { onClick: () => void }) {
  const { t } = useI18n();
  return <Button autoFocus size="icon" variant="ghost" className="-me-2 -mt-1.5 shrink-0 text-muted" title={t("strip.fold")} aria-label={t("strip.fold")} aria-expanded onClick={onClick}><ChevronUp /></Button>;
}
