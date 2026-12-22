// Apart from updates.ts, which the navigation uses: the whole changelog would
// otherwise be part of the first bundle.
import changelog from "../../../CHANGELOG.md?raw";

/** Notes for a version from the CHANGELOG.md bundled with the app (used for
 * releases published before their notes were attached on GitHub). */
export function bundledNotes(version: string): string {
  const lines = changelog.split("\n");
  const start = lines.findIndex((l) => l.trim() === `## v${version}`);
  if (start < 0) return "";
  const end = lines.findIndex((l, i) => i > start && l.startsWith("## "));
  return lines.slice(start + 1, end < 0 ? undefined : end).join("\n").trim();
}
