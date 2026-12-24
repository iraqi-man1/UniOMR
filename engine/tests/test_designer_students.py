"""The designer's student list: names in, one personal sheet each, and the
printed pages read back to the right student in every look."""

import base64
import io

import cv2
import numpy as np
import pytest
from openpyxl import Workbook

from uniomr.design.arrange import default_design, toggle_element
from uniomr.design.compiler import compile_layout, has_errors
from uniomr.design.model import SHEET_THEMES, normalize_design, sheet_color
from uniomr.omr.reader import read_sheet
from uniomr.paths import DataDirs
from uniomr.pdf.raster import render_page
from uniomr.pdf.renderer import parse_qr_payload, qr_payload, render_pdf
from uniomr.services.app import Services
from uniomr.services.base import ServiceError
from uniomr.services.roster import parse_list, with_seats

from test_personal_sheets import call, err


@pytest.fixture
def svc(tmp_path):
    return Services(DataDirs(tmp_path))


def xlsx(rows):
    wb = Workbook()
    for r in rows:
        wb.active.append(r)
    buf = io.BytesIO()
    wb.save(buf)
    return base64.b64encode(buf.getvalue()).decode()


def page_bgr(pdf, i, dpi=200):
    return cv2.cvtColor(np.array(render_page(pdf, i, dpi).convert("RGB")), cv2.COLOR_RGB2BGR)


# ------------------------------------------------------------------ reading lists
def test_a_list_needs_no_header_and_no_numbers():
    assert [(r["student_number"], r["full_name"]) for r in parse_list([["علي حسن"], ["زهراء كريم"]])] == [("", "علي حسن"), ("", "زهراء كريم")]
    assert [(r["student_number"], r["full_name"]) for r in parse_list([["1", "علي حسن", "٢٠٢٣٠٠٠١"], ["2", "زهراء كريم", "20230002"]])] \
        == [("20230001", "علي حسن"), ("20230002", "زهراء كريم")]
    # The list's own numbering isn't a student number.
    assert [r["student_number"] for r in parse_list([["1", "علي حسن"], ["2", "زهراء"]])] == ["", ""]
    # One cell with everything.
    assert parse_list([["3- Ali Hassan 20230007"]])[0] == {"row": 1, "student_number": "20230007", "full_name": "Ali Hassan"}
    assert parse_list([["الاسم"], ["علي"]])[0]["full_name"] == "علي"
    # Lines of different shapes.
    assert [(r["student_number"], r["full_name"]) for r in parse_list([["777", "قديم"], ["جديد"], ["2", "علي", "20230001"]])] \
        == [("777", "قديم"), ("", "جديد"), ("20230001", "علي")]


def test_seats_and_halls():
    out = with_seats([{"id": i} for i in range(5)], {"start": 1, "per_hall": 2, "hall": "قاعة"})
    assert [(s["seat"], s["hall"]) for s in out] == [("1", "قاعة 1"), ("2", "قاعة 1"), ("1", "قاعة 2"), ("2", "قاعة 2"), ("1", "قاعة 3")]
    assert [s["seat"] for s in with_seats([{}, {}], {"start": 10, "hall": "A"})] == ["10", "11"]


# ------------------------------------------------------------------ the list
def test_import_gives_codes_and_is_repeatable(svc):
    tpl = call(svc, "templates.create", name="Quiz", question_count=10, options=4)["id"]
    data = xlsx([["الاسم", "القسم"], ["علي حسن", "حاسبات"], ["زهراء كريم", "حاسبات"], ["علي حسن", "حاسبات"], ["", "x"]])
    prev = call(svc, "roster.import", template_id=tpl, filename="a.xlsx", data_base64=data)
    assert (prev["added"], prev["codes_made"], prev["invalid"]) == (3, 3, 1)
    assert call(svc, "roster.get", template_id=tpl)["students"] == []  # a preview writes nothing
    done = call(svc, "roster.import", template_id=tpl, filename="a.xlsx", data_base64=data, mode="commit")
    codes = [s["student_number"] for s in done["students"]]
    assert len(set(codes)) == 3 and all(len(c) == 8 for c in codes)
    again = call(svc, "roster.import", template_id=tpl, filename="a.xlsx", data_base64=data, mode="commit")
    assert (again["added"], again["already"]) == (0, 3)
    assert [s["student_number"] for s in again["students"]] == codes


def test_removing_from_the_list_keeps_students_used_elsewhere(svc):
    tpl = call(svc, "templates.create", name="Quiz", question_count=10, options=4)["id"]
    old = call(svc, "students.save", student={"student_number": "777", "full_name": "قديم", "department": "D"})
    got = call(svc, "roster.import", template_id=tpl, text="777, قديم\nجديد اول\nجديد ثاني", mode="commit")["students"]
    assert len(got) == 3 and got[0]["department"] == "D"
    exam = call(svc, "exams.create", name="E", template_id=tpl, with_roster=True)
    assert call(svc, "exams.get", id=exam["id"])["enrolled"] == 3
    other = call(svc, "roster.save", template_id=tpl, student={"full_name": "ثالث", "student_number": ""})["students"]
    assert len(other) == 4
    assert call(svc, "roster.remove", template_id=tpl)["students"] == []
    names = {s["full_name"] for s in call(svc, "students.list")}
    assert old["full_name"] in names and "جديد اول" in names and "ثالث" not in names


def test_printing_errors(svc):
    tpl = call(svc, "templates.create", name="Quiz", question_count=10, options=4)["id"]
    assert err(svc, "sheets.export", template_id=tpl, personal=True)["code"] == "no_students"
    call(svc, "roster.import", template_id=tpl, text="علي 1234567890123", mode="commit")
    assert err(svc, "sheets.export", template_id=tpl, personal=True)["code"] == "digits"


# ------------------------------------------------------------------ print -> read
def test_designer_sheets_are_matched_when_scanned(svc):
    t = call(svc, "templates.create", name="Quiz", question_count=10, options=4)
    design = toggle_element(t["design"], "student_card", True)[0]
    call(svc, "templates.update", id=t["id"], design=design)
    call(svc, "roster.import", template_id=t["id"], text="علي حسن\nزهراء كريم\nAli Kareem 20230012", mode="commit")
    exam = call(svc, "exams.create", name="E", template_id=t["id"], with_roster=True)
    out = call(svc, "sheets.export", template_id=t["id"], personal=True, numbered=True, seats={"start": 1, "per_hall": 2, "hall": "A"}, extra=1, return_data=True)
    assert out["pages"] == 4
    pdf = base64.b64decode(out["pdf_base64"])
    files = []
    for i in range(3):
        ok, png = cv2.imencode(".png", page_bgr(pdf, i))
        files.append({"name": f"p{i}.png", "data_base64": base64.b64encode(png.tobytes()).decode()})
    got = set()
    for pid in call(svc, "scan.import", exam_id=exam["id"], files=files)["added"]:
        got.add(call(svc, "scan.process", paper_id=pid)["paper"]["student_number"])
    assert got == {s["student_number"] for s in call(svc, "roster.get", template_id=t["id"])["students"]}


def test_a_sheet_bubbled_with_another_number_goes_to_review(svc):
    tpl = call(svc, "templates.create", name="Quiz", question_count=5, options=4)["id"]
    call(svc, "roster.import", template_id=tpl, text="علي 20230001\nزهراء 20230002", mode="commit")
    exam = call(svc, "exams.create", name="E", template_id=tpl, with_roster=True)
    pdf = base64.b64decode(call(svc, "sheets.export", template_id=tpl, personal=True, return_data=True, sort="number")["pdf_base64"])
    ok, png = cv2.imencode(".png", page_bgr(pdf, 0))
    pid = call(svc, "scan.import", exam_id=exam["id"], files=[{"name": "p.png", "data_base64": base64.b64encode(png.tobytes()).decode()}])["added"][0]
    paper, ex, layout = svc._paper_job(pid)
    from uniomr.services.scanning import recognize

    outcome = recognize(paper["source_file"], paper["page_index"], layout, {})
    assert outcome["result"]["qr"]["student"] == "20230001"
    outcome["result"]["ids"]["student_id"]["value"] = "20230002"
    got = svc._store_outcome(paper, ex, outcome)["paper"]
    assert got["status"] == "needs_review" and "student_id_conflict" in str(got)


def test_qr_payload_names_the_student():
    assert parse_qr_payload(qr_payload("abcdefabcdef", 3, "0042")) == {"layout_id": "abcdefabcdef", "serial": 3, "student": "0042"}
    assert parse_qr_payload(qr_payload("abcdefabcdef", 3)) == {"layout_id": "abcdefabcdef", "serial": 3}


LOUD = {"zebra": True, "row_groups": 5, "page_border": "double", "watermark": "text", "watermark_text": "جامعة", "color": "custom", "custom_color": "#ffee00"}


@pytest.mark.parametrize("theme", SHEET_THEMES)
@pytest.mark.parametrize("extra", [{}, LOUD], ids=["plain", "loud"])
def test_no_look_changes_the_layout_or_reads_as_a_mark(theme, extra):
    base = toggle_element(default_design(40, 4, language="ar"), "student_card", True)[0]
    design = normalize_design({**base, "style": {**base["style"], "theme": theme, **extra}})
    layout, issues = compile_layout(design)
    assert layout["layout_id"] == compile_layout(base)[0]["layout_id"] and not has_errors(issues)
    student = {"student_number": "20230012", "full_name": "زهراء حسين علي", "department": "حاسبات", "seat": "4"}
    pdf = render_pdf(design, {"university_name": "جامعة"}, None, serial_start=0, students=[student])[0]
    res = read_sheet(page_bgr(pdf, 0), layout)
    assert res["qr"]["student"] == "20230012"
    assert res["ids"]["student_id"]["value"] == "20230012"
    assert [a["detected"] for a in res["answers"] if a["detected"]] == [] and not any(a["needs_review"] for a in res["answers"] if a["flag"] != "blank")
    assert max(max(a["ratios"].values() if isinstance(a["ratios"], dict) else a["ratios"]) for a in res["answers"]) < 0.2


def test_a_light_custom_colour_is_darkened():
    r, g, b = sheet_color({"color": "custom", "custom_color": "#ffee00"})
    assert 0.299 * r + 0.587 * g + 0.114 * b <= 0.401


def test_unknown_order_is_refused(svc):
    tpl = call(svc, "templates.create", name="Q", question_count=5, options=4)["id"]
    with pytest.raises(ServiceError):
        svc._roster_rows(tpl, "x; DROP TABLE students")
