import { ArrowDownCircle, Moon, Pin, Search, Sun } from "lucide-react";
import { useEffect, useLayoutEffect, useRef, useState, type ComponentType, type CSSProperties, type ReactNode } from "react";
import { BrandMark } from "@/components/BrandMark";
import { useI18n } from "@/lib/i18n";
import { useNavPrefs } from "@/lib/navprefs";
import { calmMotion, liteMode } from "@/lib/perf";
import { useTheme } from "@/lib/theme";
import { useAvailableUpdate } from "@/lib/updates";
import { cn } from "@/lib/utils";
import { Badge, useBadges, useNavArrange, usePinned } from "./Sidebar";

/** Every page has its own colour, like an app: found by colour before the
 *  name is read. [top, bottom] of the tile's gradient. */
const TILE: Record<string, [string, string]> = {
  dashboard: ["#23835c", "#0f4a31"], profile: ["#6385c4", "#365694"], designer: ["#dd9c30", "#a5660e"], templates: ["#3ca39d", "#1c6a67"],
  exams: ["#7779cd", "#4648a0"], scan: ["#34a673", "#176446"], results: ["#4594db", "#1f63a8"], reports: ["#dc6a5f", "#a43830"],
  settings: ["#919ca6", "#57616b"], updates: ["#61a4b8", "#2e697e"], theme: ["#4a5661", "#1d242a"], update: ["#f0c869", "#c08a22"],
};
const PAPER: [string, string] = ["#ffffff", "#e3e9e4"]; // two light tiles, with dark glyphs

const GAP = 8;       // between two tiles at rest
const SEP = 17;      // a separator with its room
const PAD = 7;       // glass around the tiles
const PEAK = 0.55;   // the tile under the pointer is this much larger
const REACH = 2.6;   // …and its neighbours follow, this many tiles away

/** The navigation as a macOS dock: a pane of glass with one app tile per page.
 *  Tiles grow out of the dock under the pointer and push their neighbours
 *  aside, the glass widens with them, the page's name floats above, a tile
 *  hops when it is opened and the open page has a dot under it.
 *
 *  The movement runs outside React. Nothing is laid out again: tiles and slots
 *  only get transforms, and the glass is one absolutely placed element. The
 *  spot under the pointer never moves, so the tile aimed at stays there. */
export function Dock({ active }: { active: string }) {
  const { t } = useI18n();
  const { prefs } = useNavPrefs();
  const { mode, setMode } = useTheme();
  const badges = useBadges();
  const pinned = usePinned();
  const update = useAvailableUpdate();
  const dark = mode === "dark" || (mode === "system" && window.matchMedia?.("(prefers-color-scheme: dark)").matches);

  const screen = useRef<HTMLDivElement>(null);
  const dock = useRef<HTMLElement>(null);
  const glass = useRef<HTMLSpanElement>(null);
  const arr = useNavArrange(dock);
  const { groups, editing } = arr;

  // Tile size: the user's choice, smaller when the window can't hold them all.
  const tiles = groups.reduce((n, g) => n + g.items.length, 0) + (pinned && !editing ? 1 : 0) + (update ? 1 : 0) + 2;
  const [room, setRoom] = useState(1440);
  useLayoutEffect(() => {
    const el = screen.current;
    if (!el) return;
    const read = () => setRoom(el.clientWidth);
    read();
    const ro = new ResizeObserver(read);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  const size = Math.max(26, Math.min(prefs.size === "mini" ? 38 : 50, Math.floor((room - 40 - 2 * PAD - groups.length * SEP) / tiles) - GAP));

  // ------------------------------------------------------------ magnification
  const slots = useRef<{ el: HTMLElement; tile: HTMLElement | null; left: number; w: number; k: number }[]>([]);
  const pointer = useRef<number | null>(null); // null: the pointer is elsewhere
  const anchor = useRef(0);                    // where it last was (the tiles settle around it)
  const frame = useRef(0);
  const clock = useRef(0);
  const measure = () => {
    if (!dock.current || slots.current.some((s) => s.k !== 1)) return; // only at rest
    slots.current = [...dock.current.querySelectorAll<HTMLElement>("[data-slot]")].map((el) => {
      const r = el.getBoundingClientRect(); // screen pixels, like the pointer
      return { el, tile: el.querySelector<HTMLElement>("[data-tile]"), left: r.left, w: r.width, k: 1 };
    }).sort((a, b) => a.left - b.left);
  };
  const paint = (now: number) => {
    const ease = 1 - Math.exp(-Math.min(40, now - clock.current || 16) / 58); // the same speed at 60 and 144 Hz
    clock.current = now;
    const x = pointer.current;
    const list = slots.current;
    let moving = false, total = 0, before = 0;
    for (const s of list) {
      const far = x == null || editing || !s.tile ? 1 : Math.abs(x - s.left - s.w / 2) / (s.w * REACH);
      const goal = far >= 1 ? 1 : 1 + (PEAK * (Math.cos(far * Math.PI) + 1)) / 2;
      s.k += (goal - s.k) * ease;
      if (Math.abs(goal - s.k) < 0.002) s.k = goal; else moving = true;
      const grown = size * (s.k - 1);
      total += grown;
      before += grown * Math.max(0, Math.min(1, (anchor.current - s.left) / s.w)); // growth to the left of the pointer
    }
    let sum = 0;
    for (const s of list) {
      const grown = size * (s.k - 1);
      const shift = sum + grown / 2 - before;
      sum += grown;
      s.el.style.translate = total < 0.05 ? "" : `${shift.toFixed(2)}px 0`;
      if (!s.tile) continue;
      s.tile.style.transform = s.k === 1 ? "" : `scale(${s.k.toFixed(4)})`;
      s.el.style.setProperty("--k", s.k.toFixed(3));
    }
    if (glass.current) { glass.current.style.left = `${(-before).toFixed(2)}px`; glass.current.style.right = `${(before - total).toFixed(2)}px`; }
    frame.current = moving ? requestAnimationFrame(paint) : 0;
  };
  const follow = (e: React.PointerEvent) => {
    if (e.pointerType === "touch" || liteMode() || editing) return;
    if (!frame.current) measure();
    pointer.current = anchor.current = e.clientX;
    if (!frame.current) { clock.current = performance.now(); frame.current = requestAnimationFrame(paint); }
  };
  const settle = () => {
    pointer.current = null;
    if (!frame.current && slots.current.some((s) => s.k !== 1)) { clock.current = performance.now(); frame.current = requestAnimationFrame(paint); }
  };
  // Tiles came, went or changed places (the pinned exam, arranging, another
  // size): start again from their new places.
  const row = `${size}|${editing}|${pinned?.id}|${update}|${groups.map((g) => g.items.map((i) => i.key).join()).join("|")}`;
  useLayoutEffect(() => {
    cancelAnimationFrame(frame.current);
    frame.current = 0;
    for (const s of slots.current) { s.el.style.translate = ""; s.el.style.removeProperty("--k"); if (s.tile) s.tile.style.transform = ""; }
    slots.current = [];
    if (glass.current) glass.current.style.left = glass.current.style.right = "";
    if (editing || pointer.current == null) return;
    measure();
    clock.current = performance.now();
    frame.current = requestAnimationFrame(paint);
  }, [row]);
  useEffect(() => () => { cancelAnimationFrame(frame.current); frame.current = 0; }, []);

  /** A tile hops when its page is opened. */
  const hop = (e: React.MouseEvent<HTMLElement>) => {
    if (calmMotion()) return;
    e.currentTarget.querySelector<HTMLElement>("[data-tile]")?.animate(
      [{ translate: "0 0", easing: "cubic-bezier(.2,.7,.4,1)" }, { translate: "0 -16px", easing: "cubic-bezier(.6,0,.8,.4)", offset: 0.35 },
        { translate: "0 0", easing: "cubic-bezier(.2,.7,.4,1)", offset: 0.68 }, { translate: "0 -5px", easing: "cubic-bezier(.6,0,.8,.4)", offset: 0.84 }, { translate: "0 0" }],
      { duration: 620 });
  };

  // ------------------------------------------------------------------- tiles
  const face = (label: string, colours: [string, string], glyph: ReactNode, badge = 0, ink = "#fff") => (
    <>
      <span data-tile className="u-dock-tile" style={{ "--a": colours[0], "--b": colours[1], color: ink } as CSSProperties}>
        {glyph}<Badge n={badge} mini />
      </span>
      <span className="u-dock-name" aria-hidden dir="auto">{label}</span>
    </>
  );
  const page = (key: string, href: string, label: string, Icon: ComponentType<{ className?: string }>, o: { badge?: number; group?: string; i?: number; paper?: boolean; tour?: boolean } = {}) => {
    const open = active === key;
    return (
      <a key={key} href={href} data-slot data-tour={key} data-flip={o.group ? key : undefined} aria-label={o.badge ? `${label} (${o.badge})` : label} aria-current={open ? "page" : undefined}
        {...(o.group ? arr.bind(o.group, key) : {})} onClick={open ? undefined : hop}
        className={cn("u-dock-slot", o.group && arr.look(key, o.i ?? 0))}>
        {o.group && arr.ctrl(key, "-start-0.5 text-white ring-surface")}
        {face(label, o.paper ? PAPER : TILE[key] ?? TILE.settings, key === "dashboard" ? <BrandMark /> : <Icon />, o.badge, o.paper ? "#8a5a0c" : undefined)}
        <span aria-hidden className={cn("u-dock-dot", open && "opacity-100")} />
      </a>
    );
  };
  const separator = <span data-slot aria-hidden className="u-dock-sep" style={{ width: SEP }} />;

  return (
    <div ref={screen} className="pointer-events-none fixed inset-x-0 bottom-2 z-40 flex flex-col items-center gap-2">
      {arr.done && <div className="pointer-events-auto">{arr.done}</div>}
      <nav ref={dock} onPointerEnter={follow} onPointerMove={follow} onPointerLeave={settle} data-editing={editing || undefined}
        style={{ "--s": `${size}px`, "--gap": `${GAP}px`, padding: PAD, paddingBottom: PAD + 5 } as CSSProperties}
        className="u-dock pointer-events-auto relative flex items-end">
        <span ref={glass} aria-hidden className="u-dock-glass" />
        {groups.map((g, gi) => (
          <div key={g.group} className="flex items-end">
            {gi > 0 && separator}
            {g.items.map((it, i) => page(it.key, `#/${it.key}`, t(it.label), it.icon, { group: g.group, i, badge: it.key === "scan" ? badges?.review ?? 0 : 0 }))}
            {g.group === "nav.group.exams" && pinned && !editing && page("pinned", `#/scan/${pinned.id}`, pinned.name, Pin, { paper: true })}
          </div>
        ))}
        {separator}
        {update && page("update", "#/updates", t("upd.banner", { v: update }), ArrowDownCircle)}
        <button type="button" data-slot aria-label={t("pal.button")} onClick={() => window.dispatchEvent(new Event("uniomr:palette"))} className="u-dock-slot">
          {face(t("pal.button"), PAPER, <Search />, 0, "#2f3f37")}
        </button>
        <button type="button" data-slot aria-label={t(dark ? "set.theme.light" : "set.theme.dark")} onClick={() => setMode(dark ? "light" : "dark")} className="u-dock-slot">
          {face(t(dark ? "set.theme.light" : "set.theme.dark"), TILE.theme, <span key={dark ? "d" : "l"} className="u-pop flex text-gold">{dark ? <Sun /> : <Moon />}</span>)}
        </button>
      </nav>
    </div>
  );
}
