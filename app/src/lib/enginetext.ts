/** The engine writes its messages in English (they also go to its log). In the
 *  Arabic interface they are shown in Arabic: exact texts first, then the ones
 *  that carry a number or a name. An unknown message is shown as it is. */
import { storageGet } from "./utils";

const EXACT: Record<string, string> = {
  "File is not a readable image or PDF": "الملف ليس صورة أو PDF يمكن قراءته",
  "The file is not a readable image or PDF": "الملف ليس صورة أو PDF يمكن قراءته",
  "Save the Remark export as Excel (.xlsx) or CSV and try again": "احفظ ملف Remark بصيغة Excel (.xlsx) أو CSV ثم أعد المحاولة",
  "Supported: PDF, PNG, JPG, TIFF, BMP": "الصيغ المدعومة: PDF وPNG وJPG وTIFF وBMP",
  "A grading run is already in progress": "توجد قراءة جارية الآن. انتظر حتى تكتمل",
  "Fix the design errors before running the readability check": "أصلح أخطاء التصميم قبل فحص قابلية القراءة",
  "Fix the region errors before running the readability check": "أصلح أخطاء المناطق قبل فحص قابلية القراءة",
  "The template has layout errors; fix them in the designer first": "في القالب أخطاء تخطيط. أصلحها في المصمم أولاً",
  "A template with this name already exists": "يوجد قالب بهذا الاسم",
  "No graded papers to report": "لا توجد أوراق مصححة لإنشاء التقرير",
  "The file has no rows": "الملف لا يحتوي على صفوف",
  "This exam uses an existing sheet: print it from its original source": "هذا الامتحان يستخدم ورقة جاهزة. اطبعها من مصدرها الأصلي",
  "This is an existing sheet: print it from its original source, not from UniOMR": "هذه ورقة جاهزة. اطبعها من مصدرها الأصلي",
  "Some students have scanned papers; their records are kept for the results history": "لبعض الطلاب أوراق ممسوحة، فلا يمكن حذفهم حفاظاً على سجل النتائج",
  "Calibration needs at least 20 marked and 20 empty bubbles from processed or reviewed papers": "تحتاج المعايرة إلى 20 دائرة مظللة و20 دائرة فارغة على الأقل من أوراق مقروءة",
  "Choose students or a filter": "اختر طلاباً أو تصفية",
  "Logo must be a PNG, JPG or SVG image": "يجب أن يكون الشعار صورة PNG أو JPG أو SVG",
  "Logo file is larger than 8 MB": "حجم ملف الشعار أكبر من 8 ميغابايت",
  "The download is damaged (checksum mismatch); try again": "الملف المنزّل تالف. أعد المحاولة",
  "The image resolution is too low; scan the blank sheet at 150-300 dpi": "دقة الصورة منخفضة. امسح الورقة الفارغة بدقة 150 إلى 300 نقطة",
  "Use an Excel (.xlsx) or CSV file": "استخدم ملف Excel (.xlsx) أو CSV",
  "Process the paper successfully before reviewing it": "يجب قراءة الورقة بنجاح قبل مراجعتها",
  "Choose the student-ID column": "اختر عمود الرقم الجامعي",
  "The examination has no sheet layout": "لا يوجد مخطط ورقة لهذا الامتحان",
  "No question columns were found (expected headers like Q1, Q2 … or 1, 2 …)": "لم يُعثر على أعمدة الأسئلة (العناوين المتوقعة: Q1 وQ2 أو 1 و2)",
  "Add this exam's students first (import them from Excel)": "أضف طلاب هذا الامتحان أولاً (استوردهم من Excel)",
  "Choose which version (form) of the exam this paper is": "اختر نموذج الامتحان لهذه الورقة",
  "Backup file not found": "لم يُعثر على ملف النسخة الاحتياطية",
  "Backup file failed SQLite integrity check": "ملف النسخة الاحتياطية تالف",
  "File is not a UniOMR database backup": "هذا الملف ليس نسخة احتياطية من UniOMR",
  "Backup was created by a newer UniOMR version": "أُنشئت هذه النسخة بإصدار أحدث من UniOMR",
  "Examination not found": "لم يُعثر على الامتحان. ربما حُذف",
  "Folder not found": "لم يُعثر على المجلد",
  "Paper not found": "لم يُعثر على الورقة. ربما حُذفت",
  "Student not found": "لم يُعثر على الطالب",
  "Template not found": "لم يُعثر على القالب. ربما حُذف",
  "That paper has no recognised answers": "لا توجد إجابات مقروءة في هذه الورقة",
  "The blank sheet image is missing": "صورة الورقة الفارغة مفقودة",
  "The blank reference copy of this sheet is missing": "النسخة الفارغة المرجعية لهذه الورقة مفقودة",
  "This version has no Windows installer": "لا يوجد ملف تثبيت لويندوز في هذا الإصدار",
  "A folder needs a name": "اكتب اسماً للمجلد",
  "Choose at least one column": "اختر عموداً واحداً على الأقل",
  "Copies must be between 1 and 5000": "عدد النسخ من 1 إلى 5000",
  "Curve value out of range": "قيمة التعديل خارج الحدود المسموحة",
  "Please correct the highlighted fields": "صحّح الحقول المحددة",
  "Some answers are invalid": "بعض الإجابات غير صحيحة",
  "Template name is required": "اكتب اسماً للقالب",
  "Template name is too long": "اسم القالب طويل جداً",
  "Thresholds must satisfy 0 < empty < filled < 1": "يجب أن يكون حد الفراغ أقل من حد التظليل، وكلاهما بين 0 و1",
  "Dark level must be between 40 and 230": "مستوى العتمة من 40 إلى 230",
  "The scan is blank or unreadable": "الصورة فارغة أو لا يمكن قراءتها",
  "This scan does not match the sheet layout (too few matching features)": "الورقة لا تطابق تصميم هذا الامتحان",
  "This scan does not match the sheet layout": "الورقة لا تطابق تصميم هذا الامتحان",
  "This sheet belongs to a different sheet layout / examination": "هذه الورقة تعود لتصميم أو امتحان آخر",
  "Registration markers have inconsistent sizes": "أحجام مربعات الزوايا غير متناسقة. أعد مسح الورقة مستوية",
  "Could not identify the top-left (bullseye) marker": "تعذّر تحديد اتجاه الورقة من مربعات الزوايا",
  "The blank sheet has too little printed detail to align scans": "تفاصيل الورقة الفارغة قليلة ولا تكفي لمحاذاة المسوحات",
  "Could not find the names column. Name it “Name / الاسم”.": "لم يُعثر على عمود الأسماء. اكتب في أول صف: «الاسم»",
  "Add students to this sheet's list first": "أضف طلاباً إلى قائمة هذه الورقة أولاً",
  "Seat numbers must be whole numbers": "أرقام المقاعد يجب أن تكون أعداداً صحيحة",
  "At most 5000 students in one list": "الحد الأقصى 5000 طالب في القائمة",
  "Personal sheets need a student ID grid or a QR code on the sheet": "أضف دوائر الرقم الجامعي أو رمز QR إلى الورقة حتى يُعرف صاحبها",
  // field errors
  "Required": "مطلوب", "Invalid": "غير صحيح", "Already used": "مستخدم من قبل", "Must be a number": "يجب أن يكون رقماً",
  "Name is required": "الاسم مطلوب", "University name is required": "اسم الجامعة مطلوب", "Between 1 and 4": "من 1 إلى 4",
  "Another student already has this number": "هذا الرقم مسجّل لطالب آخر", "Student number must be 1–14 digits": "الرقم الجامعي من 1 إلى 14 رقماً",
  "At least one grade is required": "أضف تقديراً واحداً على الأقل", "Each grade needs a minimum percentage and a name": "لكل تقدير حد أدنى واسم",
  "Marks must be 0–100": "الدرجة من 0 إلى 100", "Question not on the sheet": "السؤال غير موجود في الورقة",
};

const PATTERNS: [RegExp, string][] = [
  [/^Registration marker\(s\) not found at image corner\(s\): (.+)$/, "لم تظهر مربعات الزوايا في الصورة ($1). تأكد أن الورقة كاملة"],
  [/^Page (\d+) not found in (?:PDF|image file)$/, "الصفحة $1 غير موجودة في الملف"],
  [/^No registered student has number (.+)$/, "لا يوجد طالب مسجّل بالرقم $1"],
  [/^This examination has no version (.+)$/, "لا يوجد نموذج $1 في هذا الامتحان"],
  [/^Invalid answer for question (\d+)$/, "إجابة غير صحيحة للسؤال $1"],
  [/^(\d+) ambiguous answers still need a decision$/, "إجابات غير واضحة تحتاج قرارك: $1"],
  [/^Could not find the student number and name columns/, "لم يُعثر على عمودي الرقم الجامعي والاسم. اكتب في أول صف: «الرقم الجامعي» و«الاسم»"],
  [/^Cannot read Excel file: /, "تعذّرت قراءة ملف Excel. تأكد أنه غير تالف"],
  [/^Cannot read file: /, "تعذّرت قراءة الملف. تأكد أنه موجود وغير مفتوح في برنامج آخر"],
  [/^Cannot open the phone connection: /, "تعذّر فتح الاتصال مع الموبايل. تحقق من الشبكة وجدار الحماية"],
  [/^Unsupported image format (.+?); /, "صيغة الصورة $1 غير مدعومة. استخدم PNG أو JPG أو SVG"],
  [/^Must be between (.+) and (.+)$/, "من $1 إلى $2"],
  [/^At most (\d+) characters$/, "الحد الأقصى $1 حرفاً"],
  [/^Use letters A–(.)$/, "استخدم الحروف من A إلى $1"],
  [/^Not enough free codes with (\d+) digits/, "لا تكفي الأكواد المتاحة بـ$1 خانات. زد عدد خانات دوائر الرقم الجامعي"],
  [/^The longest student number has (\d+) digits, the sheet's ID grid only (\d+)$/, "أطول رقم جامعي $1 خانة، ودوائر الورقة $2 فقط. وسّعها من المصمم"],
  [/^Duplicate of row (\d+) in this file$/, "مكرر مع الصف $1 في هذا الملف"],
];

const arabic = () => storageGet("uniomr.lang") !== "en";

export function engineText(message: string): string {
  if (!message || !arabic()) return message;
  const exact = EXACT[message];
  if (exact) return exact;
  for (const [re, out] of PATTERNS) {
    const m = re.exec(message);
    if (m) return out.replace(/\$(\d)/g, (_, i) => m[Number(i)] ?? "");
  }
  return message;
}

/** Field errors ({"name": "Required"}) with every text shown in the user's language. */
export function engineData(data: unknown): unknown {
  if (!data || typeof data !== "object" || Array.isArray(data)) return data;
  return Object.fromEntries(Object.entries(data).map(([k, v]) => [k, typeof v === "string" ? engineText(v) : v]));
}
