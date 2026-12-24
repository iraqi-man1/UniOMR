-- v9: the student list of a sheet template (personal sheets from the designer).
-- made = 1 when the list itself created the student record.
CREATE TABLE IF NOT EXISTS template_students (
  template_id INTEGER NOT NULL REFERENCES templates(id) ON DELETE CASCADE,
  student_id INTEGER NOT NULL REFERENCES students(id) ON DELETE CASCADE,
  position INTEGER NOT NULL DEFAULT 0,
  made INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (template_id, student_id)
)
;
