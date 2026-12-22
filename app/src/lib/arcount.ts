/** Arabic nouns change with the number before them: 1 "ورقة واحدة",
 *  3–10 "أوراق", 11–99 "طالباً". The dictionary keeps the plain form
 *  ("{n} ورقة") and this puts the right one in place. */
const FORMS: Record<string, [one: string, few: string, many: string]> = {
  "ورقة": ["ورقة واحدة", "أوراق", "ورقة"], "صفحة": ["صفحة واحدة", "صفحات", "صفحة"], "صورة": ["صورة واحدة", "صور", "صورة"],
  "إجابة": ["إجابة واحدة", "إجابات", "إجابة"], "درجة": ["درجة واحدة", "درجات", "درجة"], "نسخة": ["نسخة واحدة", "نسخ", "نسخة"],
  "ملاحظة": ["ملاحظة واحدة", "ملاحظات", "ملاحظة"], "طالب": ["طالب واحد", "طلاب", "طالباً"], "سؤال": ["سؤال واحد", "أسئلة", "سؤالاً"],
  "سؤالاً": ["سؤال واحد", "أسئلة", "سؤالاً"], "يوم": ["يوم واحد", "أيام", "يوماً"],
};
const RE = new RegExp(`(\\/ ?)?(\\d+) (${Object.keys(FORMS).sort((a, b) => b.length - a.length).join("|")})(?![\\u0621-\\u0652])`, "g");

export function arabicCounts(s: string): string {
  return s.replace(RE, (all, slash: string | undefined, num: string, noun: string) => {
    const n = Number(num), r = n % 100, [one, few, many] = FORMS[noun];
    if (n === 1 && !slash) return one;
    const form = r >= 3 && r <= 10 ? few : r >= 11 ? many : noun;
    return `${slash ?? ""}${num} ${form}` || all;
  });
}
