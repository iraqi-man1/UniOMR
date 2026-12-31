import { ChevronDown } from "lucide-react";
import { useEffect, useId, useRef, useState, type ReactNode } from "react";
import { Button } from "./button";

/** A button that opens a small panel of settings under it. The panel stays
 *  open while they are changed; Esc or a click elsewhere closes it. */
export function Popover({ label, icon, children }: { label: ReactNode; icon?: ReactNode; children: ReactNode }) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  const id = useId();
  useEffect(() => {
    if (!open) return;
    const away = (e: PointerEvent) => { if (!ref.current?.contains(e.target as Node)) setOpen(false); };
    const esc = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      e.stopPropagation();
      setOpen(false);
      ref.current?.querySelector("button")?.focus();
    };
    document.addEventListener("pointerdown", away);
    document.addEventListener("keydown", esc, true);
    return () => { document.removeEventListener("pointerdown", away); document.removeEventListener("keydown", esc, true); };
  }, [open]);
  return (
    <div ref={ref} className="relative">
      <Button aria-expanded={open} aria-controls={open ? id : undefined} onClick={() => setOpen((o) => !o)}>{icon}{label}<ChevronDown className="!size-3.5 text-muted" /></Button>
      {open && <div id={id} className="u-fade absolute end-0 top-full z-40 mt-1 w-80 rounded-lg border border-border bg-surface p-3 shadow-lg">{children}</div>}
    </div>
  );
}
