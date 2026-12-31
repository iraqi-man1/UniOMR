import { useEffect, useRef, useState } from "react";
import { FileWarning } from "lucide-react";
import { api } from "@/lib/engine";
import type { TemplateSummary } from "@/lib/types";
import { cn } from "@/lib/utils";

/** Drawn sheets, kept while the app is open (a changed template gets a new
 *  `updated_at`, so an old picture is never shown for it). */
const cache = new Map<number, { at: string; src: string }>();
let queue: Promise<unknown> = Promise.resolve();

async function draw(tp: TemplateSummary): Promise<string> {
  const hit = cache.get(tp.id);
  if (hit?.at === tp.updated_at) return hit.src;
  const png = tp.imported
    ? (await api.templates.sheetImage(tp.id)).png_base64
    : (await api.designer.preview((await api.templates.get(tp.id)).design as Parameters<typeof api.designer.preview>[0], 50)).png_base64;
  const src = `data:image/png;base64,${png}`;
  cache.set(tp.id, { at: tp.updated_at, src });
  return src;
}

/** A small picture of the template's own sheet. Decorative: the name is next
 *  to it. Drawn when it comes near the screen, one at a time. */
export function SheetThumb({ tp, className }: { tp: TemplateSummary; className?: string }) {
  const ref = useRef<HTMLDivElement>(null);
  const [src, setSrc] = useState(() => { const c = cache.get(tp.id); return c?.at === tp.updated_at ? c.src : undefined; });
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    let live = true;
    const seen = new IntersectionObserver(([e]) => {
      if (!e.isIntersecting) return;
      seen.disconnect();
      queue = queue.then(() => (live ? draw(tp).then((s) => { if (live) { setSrc(s); setFailed(false); } }) : undefined)).catch(() => { if (live) setFailed(true); });
    }, { rootMargin: "200px" });
    seen.observe(el);
    return () => { live = false; seen.disconnect(); };
  }, [tp.id, tp.updated_at, tp.imported]);
  return (
    <div ref={ref} aria-hidden className={cn("flex shrink-0 items-center justify-center overflow-hidden rounded-md border border-border bg-white", tp.orientation === "landscape" ? "aspect-[297/210]" : "aspect-[210/297]", className)}>
      {src ? <img src={src} alt="" className="u-fade size-full object-contain" draggable={false} /> : failed ? <FileWarning className="size-5 text-neutral-500" /> : null}
    </div>
  );
}
