"""Student data is never lost or changed by an unrelated action, scores land
in the right place, and the version the engine reports is the app's version."""

import base64
import json
import re
import threading
import time
import urllib.error
import urllib.request
from pathlib import Path

import pytest

import uniomr
from uniomr.paths import DataDirs
from uniomr.rpc.server import Dispatcher, serve_http
from uniomr.services.app import METHODS, Services
from uniomr.services.curve import _stats

ROOT = Path(__file__).resolve().parents[2]


def toml_version(path: Path) -> str:
    return re.search(r'^version = "([^"]+)"', path.read_text("utf-8"), re.M).group(1)


def call(svc, method, **params):
    return getattr(svc, METHODS[method])(**params)


def csv(text: str) -> dict:
    return {"filename": "s.csv", "data_base64": base64.b64encode(text.encode("utf-8")).decode(), "mode": "commit"}


@pytest.fixture
def svc(tmp_path):
    return Services(DataDirs(tmp_path))


def make_exam(svc, name="E", questions=10):
    tpl = call(svc, "templates.create", name=f"T-{name}", question_count=questions, options=4)
    return call(svc, "exams.create", name=name, template_id=tpl["id"], marks_per_question=1)


def test_every_part_has_the_same_version():
    """An engine left on the old version offers the installed release as an update, for ever."""
    app = ROOT / "app"
    want = json.loads((app / "package.json").read_text("utf-8"))["version"]
    assert json.loads((app / "src-tauri" / "tauri.conf.json").read_text("utf-8"))["version"] == want
    assert toml_version(app / "src-tauri" / "Cargo.toml") == want
    assert toml_version(ROOT / "engine" / "pyproject.toml") == want
    assert uniomr.__version__ == want


def test_clearing_an_exam_list_keeps_everyone_else(svc):
    call(svc, "students.save", student={"student_number": "900", "full_name": "Registered, in no exam"})
    exam = make_exam(svc)
    call(svc, "students.import", **csv("id,name\n1,Ali\n2,Sara\n"), enrol_exam_id=exam["id"])
    out = call(svc, "exams.clear_students", id=exam["id"])
    assert out["removed"] == 2 and out["deleted"] == 2
    assert [s["student_number"] for s in call(svc, "students.list")] == ["900"]


def test_import_without_a_column_keeps_what_is_stored(svc):
    call(svc, "students.save", student={"student_number": "1", "full_name": "Ali", "department": "Physics", "stage": "2", "section": "B"})
    call(svc, "students.import", **csv("id,name\n1,Ali Hassan\n"), update_existing=True)
    s = call(svc, "students.list")[0]
    assert (s["full_name"], s["department"], s["stage"], s["section"]) == ("Ali Hassan", "Physics", "2", "B")
    # A column that is in the file does replace the stored value.
    call(svc, "students.import", **csv("id,name,department\n1,Ali Hassan,Chemistry\n"), update_existing=True)
    s = call(svc, "students.list")[0]
    assert (s["department"], s["stage"]) == ("Chemistry", "2")


def test_import_reads_arabic_digits(svc):
    out = call(svc, "students.import", **csv("الرقم الجامعي,الاسم\n٢٠٢٣٠٠٠٧,زينب\n۲۰۲۳۰۰۰۸,حسن\n"))
    assert out["new"] == 2 and out["invalid"] == 0
    assert {s["student_number"] for s in call(svc, "students.list")} == {"20230007", "20230008"}
    assert call(svc, "students.save", student={"student_number": "٩٩", "full_name": "نور"})["student_number"] == "99"


def test_one_column_csv_gets_a_clear_message(svc):
    with pytest.raises(Exception) as e:
        call(svc, "students.import", **csv("الاسم\nزينب\nحسن\n"))
    assert getattr(e.value, "code", None) == "columns"


def test_negative_scores_are_in_the_lowest_bar():
    h = _stats([-5.0, 95.0], 50)["histogram"]
    assert h[0] == 1 and h[9] == 1


def test_negative_total_in_the_results_histogram(svc):
    from uniomr.db.database import utcnow

    exam = make_exam(svc)
    pid = svc.db.execute("INSERT INTO scanned_papers(exam_id, source_file, page_index, image_sha256, status, created_at) VALUES (?,?,?,?,?,?)",
                         (exam["id"], "x.png", 0, "x", "processed", utcnow())).lastrowid
    svc.db.execute("INSERT INTO results(paper_id, exam_id, correct, incorrect, unanswered, score, max_score, percentage, grade, computed_at) "
                   "VALUES (?,?,?,?,?,?,?,?,?,?)", (pid, exam["id"], 0, 10, 0, -2.5, 10, -25.0, "", utcnow()))
    hist = call(svc, "results.summary", exam_id=exam["id"])["histogram"]
    assert hist[0]["count"] == 1 and hist[9]["count"] == 0


def test_background_run_uses_what_the_exam_learned(svc, monkeypatch):
    """The app always reads in the background: the learned threshold must reach it."""
    from uniomr.services import parallel

    call(svc, "demo.create")
    exam = call(svc, "exams.list")[0]
    svc.db.execute("UPDATE exams SET learned_json = ? WHERE id = ?",
                   (json.dumps({"active": True, "filled_threshold": 0.27, "empty_threshold": 0.11}), exam["id"]))
    demo = next((svc.dirs.exports).glob("demo-*/sheet-01.png"))
    pid = call(svc, "scan.import", exam_id=exam["id"], files=[{"path": str(demo)}])["added"]
    seen = []
    monkeypatch.setattr(parallel, "iter_parallel", lambda fn, args, stop=None: seen.extend(args) or iter(()))
    call(svc, "scan.job_start", exam_id=exam["id"], paper_ids=pid)
    for _ in range(200):
        if not call(svc, "scan.job_status")["running"]:
            break
        time.sleep(0.02)
    params = seen[0][3]
    assert (params["filled_threshold"], params["empty_threshold"]) == (0.27, 0.11)


def _read_demo_sheet(svc):
    call(svc, "demo.create")
    exam = call(svc, "exams.list")[0]
    sheet = next((svc.dirs.exports).glob("demo-*/sheet-01.png"))
    pid = call(svc, "scan.import", exam_id=exam["id"], files=[{"path": str(sheet)}])["added"][0]
    call(svc, "scan.process", paper_id=pid)
    return exam, pid


def test_editing_an_answer_keeps_the_student_warning(svc):
    exam, pid = _read_demo_sheet(svc)
    svc.db.execute("UPDATE scanned_papers SET flags_json = ?, status = 'needs_review' WHERE id = ?", (json.dumps(["student_not_enrolled"]), pid))
    assert call(svc, "scan.set_cells", paper_id=pid, answers={"1": "A"})["id_problem"] == "student_not_enrolled"


def test_a_sheet_without_a_student_grid_needs_no_student(svc):
    """Sheets with no student-ID bubbles: no "unknown student", and "approve ready" takes them."""
    exam, pid = _read_demo_sheet(svc)
    row = svc.db.one("SELECT id, layout_json FROM sheet_layouts WHERE id = ?", (svc._exam_row(exam["id"])["layout_ref"],))
    layout = json.loads(row["layout_json"])
    layout["id_fields"] = []
    svc.db.execute("UPDATE sheet_layouts SET layout_json = ? WHERE id = ?", (json.dumps(layout), row["id"]))
    svc.db.execute("UPDATE scanned_papers SET student_id = NULL, flags_json = '[]', status = 'needs_review' WHERE id = ?", (pid,))
    svc.db.execute("UPDATE recognized_answers SET final_answer = COALESCE(detected, 'A') WHERE paper_id = ?", (pid,))
    assert call(svc, "scan.set_cells", paper_id=pid, answers={"1": "A"})["id_problem"] is None
    assert call(svc, "scan.approve", exam_id=exam["id"])["approved"] == [pid]


@pytest.fixture
def web(svc):
    import socket

    with socket.socket() as s:
        s.bind(("127.0.0.1", 0))
        port = s.getsockname()[1]
    threading.Thread(target=serve_http, args=(Dispatcher(svc), "127.0.0.1", port), daemon=True).start()
    time.sleep(0.3)
    return port


def _post(port, headers):
    req = urllib.request.Request(f"http://127.0.0.1:{port}/rpc", b'{"id":1,"method":"students.list"}', headers)
    try:
        with urllib.request.build_opener(urllib.request.ProxyHandler({})).open(req, timeout=5) as r:
            return r.status
    except urllib.error.HTTPError as e:
        return e.code


@pytest.mark.parametrize("origin", ["http://localhost.evil.example", "http://127.0.0.1.evil.example", "http://localhost@evil.example", "https://evil.example", "null"])
def test_web_mode_refuses_other_sites(web, origin):
    assert _post(web, {"Origin": origin}) == 403


def test_web_mode_refuses_a_rebound_host_name(web):
    assert _post(web, {"Host": "evil.example"}) == 403


def test_web_mode_serves_this_computer(web):
    assert _post(web, {}) == 200
    assert _post(web, {"Origin": "http://localhost:5173"}) == 200
    assert _post(web, {"Origin": f"http://127.0.0.1:{web}"}) == 200


def test_scores_without_a_student_are_reported(svc):
    """An approved sheet that belongs to nobody still gets a score: the summary says which one,
    until it is linked. Sheets without a student-ID grid are anonymous on purpose."""
    exam, pid = _read_demo_sheet(svc)
    svc.db.execute("UPDATE scanned_papers SET student_id = NULL, status = 'approved' WHERE id = ?", (pid,))
    call(svc, "exams.grade", id=exam["id"])
    assert call(svc, "results.summary", exam_id=exam["id"])["no_student"] == [pid]
    svc.db.execute("UPDATE scanned_papers SET status = 'needs_review' WHERE id = ?", (pid,))
    assert call(svc, "results.summary", exam_id=exam["id"])["no_student"] == []  # counted as "to review" instead
    svc.db.execute("UPDATE scanned_papers SET status = 'approved' WHERE id = ?", (pid,))
    row = svc.db.one("SELECT id, layout_json FROM sheet_layouts WHERE id = ?", (svc._exam_row(exam["id"])["layout_ref"],))
    layout = json.loads(row["layout_json"])
    layout["id_fields"] = []
    svc.db.execute("UPDATE sheet_layouts SET layout_json = ? WHERE id = ?", (json.dumps(layout), row["id"]))
    assert call(svc, "results.summary", exam_id=exam["id"])["no_student"] == []


def test_a_template_is_printed_only_after_a_print(svc, tmp_path):
    tpl = call(svc, "templates.create", name="T", question_count=10, options=4)
    exam = call(svc, "exams.create", name="E", template_id=tpl["id"])
    assert call(svc, "templates.get", id=tpl["id"])["printed"] is False  # the exam only locks the layout
    call(svc, "exams.export_sheets", id=exam["id"], copies=2, out_path=str(tmp_path / "s.pdf"))
    assert call(svc, "templates.get", id=tpl["id"])["printed"] is True


def test_exam_sheet_preview_is_the_locked_sheet(svc):
    tpl = call(svc, "templates.create", name="T", question_count=10, options=4)
    exam = call(svc, "exams.create", name="E", template_id=tpl["id"])
    before = call(svc, "exams.sheet_preview", id=exam["id"], dpi=60)["png_base64"]
    other = call(svc, "templates.create", name="Other", question_count=40, options=5)
    call(svc, "templates.update", id=tpl["id"], design=call(svc, "templates.get", id=other["id"])["design"])
    assert call(svc, "exams.sheet_preview", id=exam["id"], dpi=60)["png_base64"] == before


def test_preview_with_a_typed_profile_saves_nothing(svc):
    design = call(svc, "designer.default_design", question_count=10, options=4)
    plain = call(svc, "designer.preview", design=design, dpi=60)["png_base64"]
    typed = call(svc, "designer.preview", design=design, dpi=60, profile={"university_name": "Test University"})["png_base64"]
    assert typed != plain
    assert call(svc, "profile.get")["university_name"] == ""
    assert call(svc, "designer.preview", design=design, dpi=60)["png_base64"] == plain
