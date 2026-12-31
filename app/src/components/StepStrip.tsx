import { Check, ChevronDown, ChevronUp } from "lucide-react";
import { createContext, useContext, type ReactNode, type Ref } from "react";
import { useI18n } from "@/lib/i18n";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/misc";
import { cn } from "@/lib/utils";

/** Several strips share one line: they are its parts, not cards of their own. */
export const InBar = createContext(false);

/** A finished set-up step on one line: what is there, and the one or two
 *  things still worth doing with it. "Change" opens the full card again. */
export function StepStrip({ ref, title, done = true, onOpen, children, overlay }: {
  ref?: Ref<HTMLDivElement>; title: ReactNode; done?: boolean; onOpen?: () => void; children?: ReactNode; overlay?: ReactNode;
}) {
  const { t } = useI18n();
  const bar = useContext(InBar);
  const Box = bar ? "div" : Card;
  return (
    <Box ref={ref} className={cn("relative flex min-h-14 items-center px-3.5 py-2", bar ? "gap-2 border-e border-border" : "gap-2.5")}>
      {overlay}
      <span aria-hidden className={cn("flex size-[19px] shrink-0 items-center justify-center rounded-full border-[1.5px]", done ? "border-accent bg-accent text-accent-fg" : "border-border-strong")}>
        {done && <Check className="size-3" strokeWidth={3} />}
      </span>
      <span className="min-w-0 flex-1 truncate text-sm font-semibold">{title}</span>
      {children}
      {onOpen && (bar
        ? <Button size="icon" variant="ghost" className="size-8 shrink-0 text-muted" title={t("strip.change")} aria-label={t("strip.change")} aria-expanded={false} onClick={onOpen}><ChevronDown /></Button>
        : <Button size="sm" variant="ghost" className="shrink-0 px-2 text-muted" aria-expanded={false} onClick={onOpen}>{t("strip.change")}</Button>)}
    </Box>
  );
}

/** Folds an opened card back to its line. Takes the focus, since the button
 *  that opened the card is gone. */
export function FoldButton({ onClick }: { onClick: () => void }) {
  const { t } = useI18n();
  return <Button autoFocus size="icon" variant="ghost" className="-me-2 -mt-1.5 shrink-0 text-muted" title={t("strip.fold")} aria-label={t("strip.fold")} aria-expanded onClick={onClick}><ChevronUp /></Button>;
}
