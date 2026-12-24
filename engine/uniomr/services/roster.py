"""The student list of a sheet template: import names (Excel, CSV or pasted
text), give a code to whoever has none, and print one sheet per student."""

from __future__ import annotations

import json
import re
from typing import Any

from ..db.database import utcnow
from ..design.imported import is_imported, normalize_any
from .base import ServiceError, clean_str, unb64
from .students import DIGITS, FIELDS, ID_RE, _detect_columns, read_table

DETAILS = ("department", "stage", "section")
MAX_LIST = 5000


def _letters(s: str) -> int:
    return sum(ch.isalpha() for ch in s)


def _same_name(s: str) -> str:
    return re.sub(r"\s+", " ", s).strip().casefold()


def _text_rows(text: str) -> list[list[str]]:
    """Pasted lines: cells split by tabs, commas or semicolons."""
    rows = [[c.strip() for c in re.split(r"[\t,;،|]", ln)] for ln in text.splitlines() if ln.strip()]
    return rows


def _split_line(cell: str) -> tuple[str, str]:
    """One cell holding everything: "3- Ali Hassan 20230007" -> (number, name)."""
    s = re.sub(r"^\s*(\d{1,3}\s*[-.)_ـ]\s*|\d{1,2}\s+(?=\D))", "", cell.translate(DIGITS))
    m = re.search(r"(?<!\d)\d{3,14}(?!\d)", s)
    if not m:
        return "", s.strip()
    return m.group(0), re.sub(r"\s+", " ", (s[: m.start()] + " " + s[m.end():])).strip(" -:/()،,")


def parse_list(rows: list[list[str]]) -> list[dict]:
    """Records with full_name, student_number ("" = none given) and details.
    The header row is optional: without one the columns are told apart by
    what they hold."""
    rows = [r for r in rows if any(c.strip() for c in r)]
    if not rows:
        raise ServiceError("empty", "The file has no rows")
    mapping = _detect_columns(rows[0])
    if "full_name" in mapping:
        out = []
        for n, r in enumerate(rows[1:], start=2):
            rec = {f: clean_str(r[i] if i < len(r) else "", 200) for f, i in mapping.items()}
            out.append({"row": n, **rec})
        return out
    if "student_number" in mapping and _letters(rows[0][mapping["student_number"]]):
        raise ServiceError("columns", "Could not find the names column. Name it “Name / الاسم”.", {"header": rows[0]})
    width = max(len(r) for r in rows)
    if width == 1 or len({len(r) for r in rows}) > 1:  # lines of different shapes: each on its own
        pairs = [_split_line(" ".join(r)) for r in rows]
        return [{"row": n, "student_number": num, "full_name": name} for n, (num, name) in enumerate(pairs, start=1)]
    cols = [[(r[i] if i < len(r) else "").translate(DIGITS).strip() for r in rows] for i in range(width)]
    name_col = max(range(width), key=lambda i: sum(_letters(v) for v in cols[i]))
    number_col = None
    for i, vals in enumerate(cols):
        filled = [v for v in vals if v]
        if i == name_col or not filled or sum(bool(ID_RE.match(v)) for v in filled) < 0.8 * len(filled):
            continue
        if len(vals) > 1 and vals == [str(k) for k in range(1, len(vals) + 1)]:
            continue  # the list's own numbering 1, 2, 3 …
        number_col = i
        break
    return [{"row": n + 1, "full_name": clean_str(cols[name_col][n], 200), "student_number": cols[number_col][n] if number_col is not None else ""}
            for n in range(len(rows))]


def with_seats(students: list[dict], seats: dict | None) -> list[dict]:
    """Seat numbers in print order, and the hall when halls have a size."""
    if not seats:
        return students
    try:
        start, per_hall = max(1, int(seats.get("start") or 1)), max(0, int(seats.get("per_hall") or 0))
    except (TypeError, ValueError):
        raise ServiceError("validation", "Seat numbers must be whole numbers") from None
    hall = clean_str(seats.get("hall"), 40)
    out = []
    for i, s in enumerate(students):
        k, pos = divmod(i, per_hall) if per_hall else (0, i)
        name = f"{hall} {k + 1}".strip() if per_hall else hall
        out.append({**s, "seat": str(start + pos), "hall": name})
    return out


class RosterMixin:
    db: Any

    # ---------------------------------------------------------------- helpers
    def _grid_digits(self, design: dict) -> int | None:
        return next((b["digits"] for b in design["blocks"] if b["type"] == "id_grid" and b["kind"] == "student_id"), None)

    def _roster_design(self, template_id: int) -> dict:
        design = normalize_any(json.loads(self._template_row(template_id)["design_json"]))  # type: ignore[attr-defined]
        if is_imported(design):
            raise ServiceError("imported_sheet", "This is an existing sheet: print it from its original source, not from UniOMR")
        return design

    def _roster_rows(self, template_id: int, sort: str = "name", ids: list[int] | None = None) -> list[dict]:
        order = {"name": "s.full_name COLLATE NOCASE, s.id", "number": "LENGTH(s.student_number), s.student_number",
                 "list": "ts.position, s.id"}.get(sort)
        if not order:
            raise ServiceError("validation", "Unknown order")
        rows = self.db.all(f"SELECT s.*, ts.position FROM template_students ts JOIN students s ON s.id = ts.student_id "
                           f"WHERE ts.template_id = ? ORDER BY {order}", (int(template_id),))
        if ids is not None:
            want = {int(i) for i in ids}
            rows = [r for r in rows if r["id"] in want]
        return rows

    def _make_codes(self, n: int, digits: int, taken: set[str]) -> list[str]:
        """``n`` new codes of ``digits`` digits that no student has."""
        used = {t.lstrip("0") for t in taken} | {r["student_number"].lstrip("0") for r in self.db.all("SELECT student_number FROM students")}
        lo, hi = 10 ** (digits - 1), 10 ** digits
        nums = [int(u) for u in used if u.isdigit() and lo < int(u) < hi]
        out: list[str] = []
        # After the highest code so far; from the start again when that runs out.
        for rng in (range(max(nums, default=lo) + 1, hi), range(lo + 1, hi)):
            for k in rng:
                if len(out) == n:
                    return out
                if str(k) not in used:
                    used.add(str(k))
                    out.append(str(k))
        if len(out) < n:
            raise ServiceError("codes_full", f"Not enough free codes with {digits} digits; use more digits in the student ID grid")
        return out

    # ---------------------------------------------------------------- calls
    def roster_get(self, template_id: int) -> dict:
        self._template_row(template_id)  # type: ignore[attr-defined]
        rows = self._roster_rows(template_id, "list")
        return {"students": rows, "needed_digits": max((len(r["student_number"]) for r in rows), default=0)}

    def roster_import(self, template_id: int, filename: str = "", data_base64: str = "", path: str | None = None, text: str = "",
                      mode: str = "preview") -> dict:
        """Add students from a file or pasted text. Only the name is needed: a
        student with no number gets a code. ``mode='preview'`` writes nothing."""
        design = self._roster_design(template_id)
        if text:
            rows = _text_rows(text)
        else:
            if path:
                from pathlib import Path

                p = Path(path).expanduser()
                filename, raw = p.name, p.read_bytes()
            else:
                raw = unb64(data_base64)
            rows = read_table(raw, filename)
        parsed = parse_list(rows)
        if len(parsed) > MAX_LIST:
            raise ServiceError("validation", "At most 5000 students in one list")
        current = self._roster_rows(template_id, "list")
        by_name: dict[str, list[dict]] = {}
        for r in current:
            by_name.setdefault(_same_name(r["full_name"]), []).append(r)
        known = {r["student_number"]: r for r in self.db.all("SELECT * FROM students")}
        listed = {r["id"] for r in current}
        seen: dict[str, int] = {}
        records, problems, renamed = [], [], []
        for rec in parsed:
            num = re.sub(r"\s+", "", rec.get("student_number", "").translate(DIGITS))
            name = rec.get("full_name", "")
            errs = {}
            if not _letters(name):
                errs["full_name"] = "Name is required"
            if num and not ID_RE.match(num):
                errs["student_number"] = "Student number must be 1–14 digits"
            elif num in seen:
                errs["student_number"] = f"Duplicate of row {seen[num]} in this file"
            if errs:
                problems.append({"row": rec["row"], "student_number": num, "errors": errs})
                continue
            old = None
            if num:
                seen[num] = rec["row"]
                old = known.get(num)
                if old and _same_name(old["full_name"]) != _same_name(name):
                    renamed.append({"student_number": num, "from": old["full_name"], "to": name})
            elif by_name.get(_same_name(name)):
                old = by_name[_same_name(name)].pop(0)  # imported before: keeps its code
                num = old["student_number"]
            records.append({"id": old["id"] if old else None, "student_number": num, "full_name": name,
                            **{f: rec[f] for f in DETAILS if f in rec}})
        without = [r for r in records if not r["student_number"]]
        if without:
            digits = self._grid_digits(design) or 6
            for r, code in zip(without, self._make_codes(len(without), digits, set(seen))):
                r["student_number"], r["made_code"] = code, True
        added = sum(1 for r in records if r["id"] not in listed)
        summary = {"rows": len(parsed), "added": added, "already": len(records) - added, "codes_made": len(without), "invalid": len(problems),
                   "problems": problems[:200], "renamed": renamed[:200], "renamed_count": len(renamed), "sample": records[:50]}
        if mode != "commit":
            return summary
        now = utcnow()
        with self.db.transaction() as c:
            pos = c.execute("SELECT COALESCE(MAX(position), 0) FROM template_students WHERE template_id = ?", (int(template_id),)).fetchone()[0]
            for r in records:
                made = 0
                if r["id"] is None:
                    r["id"] = c.execute("INSERT INTO students(student_number, full_name, department, stage, section, created_at, updated_at) VALUES (?,?,?,?,?,?,?)",
                                        (r["student_number"], r["full_name"], *[r.get(f, "") for f in DETAILS], now, now)).lastrowid
                    made = 1
                else:  # only what the list has; stored details stay
                    cols = ["full_name", *[f for f in DETAILS if r.get(f)]]
                    c.execute(f"UPDATE students SET {', '.join(f'{f} = ?' for f in cols)}, updated_at = ? WHERE id = ?",
                              (*[r[f] for f in cols], now, r["id"]))
                pos += 1
                c.execute("INSERT OR IGNORE INTO template_students(template_id, student_id, position, made) VALUES (?,?,?,?)",
                          (int(template_id), r["id"], pos, made))
        self.db.log("info", "templates", "Student list imported", {"template": int(template_id), "added": added, "codes": len(without)})
        return {**summary, **self.roster_get(template_id)}

    def roster_save(self, template_id: int, student: dict) -> dict:
        """Add or edit one student of the list; an empty number gets a code."""
        design = self._roster_design(template_id)
        rec = {f: clean_str(student.get(f), 200) for f in FIELDS}
        if not rec["student_number"]:
            rec["student_number"] = self._make_codes(1, self._grid_digits(design) or 6, set())[0]
        saved = self.students_save({**rec, "id": student.get("id")})  # type: ignore[attr-defined]
        self.db.execute("INSERT OR IGNORE INTO template_students(template_id, student_id, position, made) "
                        "SELECT ?, ?, COALESCE(MAX(position), 0) + 1, ? FROM template_students WHERE template_id = ?",
                        (int(template_id), saved["id"], 0 if student.get("id") else 1, int(template_id)))
        return self.roster_get(template_id)

    def roster_remove(self, template_id: int, student_ids: list[int] | None = None) -> dict:
        """Take students (default: all) off the list. A record this list created
        is deleted when nothing else uses it."""
        rows = self.db.all("SELECT student_id, made FROM template_students WHERE template_id = ?", (int(template_id),))
        if student_ids is not None:
            want = {int(i) for i in student_ids}
            rows = [r for r in rows if r["student_id"] in want]
        with self.db.transaction() as c:
            for r in rows:
                c.execute("DELETE FROM template_students WHERE template_id = ? AND student_id = ?", (int(template_id), r["student_id"]))
                if r["made"]:
                    c.execute("""DELETE FROM students WHERE id = ? AND id NOT IN (SELECT student_id FROM exam_students)
                                 AND id NOT IN (SELECT student_id FROM template_students)
                                 AND id NOT IN (SELECT student_id FROM scanned_papers WHERE student_id IS NOT NULL)
                                 AND id NOT IN (SELECT student_id FROM results WHERE student_id IS NOT NULL)""", (r["student_id"],))
        return self.roster_get(template_id)
