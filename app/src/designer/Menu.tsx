import { ChevronDown } from "lucide-react";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { cn } from "@/lib/utils";

/** Small accessible dropdown menu. */
export function Menu({ label, icon, items, disabled, end }: { /** Open towards the start (for a menu at the end of a bar). */ end?: boolean; label: ReactNode; icon?: ReactNode; disabled?: boolean; items: { key: string; label: ReactNode; icon?: ReactNode; onSelect: () => void }[] }) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const close = (e: MouseEvent) => {
      if (!ref.current?.contains(e.target as Node)) setOpen(false);
    };
    const esc = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    document.addEventListener("mousedown", close);
    document.addEventListener("keydown", esc);
    return () => {
      document.removeEventListener("mousedown", close);
      document.removeEventListener("keydown", esc);
    };
  }, [open]);
  return (
    <div ref={ref} className="relative">
      <button
        type="button"
        disabled={disabled}
        aria-haspopup="menu"
        aria-expanded={open}
        onClick={() => setOpen((o) => !o)}
        className="inline-flex h-8 items-center gap-1.5 whitespace-nowrap rounded-md px-2.5 text-sm font-medium text-fg hover:bg-surface-2 disabled:opacity-45 [&_svg]:size-4"
      >
        {icon}
        {label}
        <ChevronDown className="!size-3.5 text-muted" />
      </button>
      {open && (
        <div role="menu" className={cn("absolute top-full z-30 mt-1 min-w-56 rounded-lg border border-border bg-surface p-1 shadow-lg", end ? "end-0" : "start-0")}>
          {items.map((it) => (
            <button
              key={it.key}
              role="menuitem"
              type="button"
              onClick={() => {
                setOpen(false);
                it.onSelect();
              }}
              className={cn("flex w-full items-center gap-2.5 rounded-md px-2.5 py-1.5 text-start text-sm hover:bg-surface-2 [&_svg]:size-4 [&_svg]:text-muted")}
            >
              {it.icon}
              {it.label}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
