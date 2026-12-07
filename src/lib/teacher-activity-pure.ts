export type TeacherActivitySource = "audit_log" | "historical_record";

export type PureTeacherActivityType =
  | "create_assignment"
  | "update_assignment"
  | "create_quiz"
  | "update_quiz"
  | "upload_material"
  | "create_post"
  | "grade_submission"
  | "update_grade"
  | "create_class"
  | "archive_class";

export type PureRecordType =
  | "assignment"
  | "quiz"
  | "material"
  | "post"
  | "submission"
  | "course_class";

export interface TeacherActivityItem {
  id: string;
  source: TeacherActivitySource;
  teacherId: string;
  teacherName: string;
  activityType: PureTeacherActivityType;
  activityLabel: string;
  subjectId: string;
  subjectName: string;
  courseClassId: string;
  courseClassName: string;
  rombelId: string;
  rombelName: string;
  academicYear: string;
  recordType: PureRecordType;
  recordId: string;
  recordTitle: string;
  description: string;
  timestamp: string;
}

export interface TeacherActivityFilter {
  teacherId?: string;
  activityType?: string;
  academicYear?: string;
  startDate?: string;
  endDate?: string;
  search?: string;
}

export const TEACHER_ACTIVITY_LABELS: Record<PureTeacherActivityType, string> = {
  create_assignment: "Membuat Tugas",
  update_assignment: "Memperbarui Tugas",
  create_quiz: "Membuat Kuis",
  update_quiz: "Memperbarui Kuis",
  upload_material: "Mengunggah Materi",
  create_post: "Membuat Pengumuman",
  grade_submission: "Menilai Tugas/Kuis",
  update_grade: "Memperbarui Nilai",
  create_class: "Membuat Kelas",
  archive_class: "Mengarsipkan Kelas",
};

const CREATE_LIKE_TYPES = new Set<PureTeacherActivityType>([
  "create_assignment",
  "create_quiz",
  "upload_material",
  "create_post",
  "grade_submission",
  "create_class",
]);

function dedupeKey(item: TeacherActivityItem): string {
  const family = CREATE_LIKE_TYPES.has(item.activityType) ? "create" : item.activityType;
  return `${item.recordType}:${item.recordId}:${family}`;
}

export function dedupeAndSortTeacherActivities(
  auditItems: TeacherActivityItem[],
  historicalItems: TeacherActivityItem[]
): TeacherActivityItem[] {
  const byKey = new Map<string, TeacherActivityItem>();

  for (const item of historicalItems) {
    const key = dedupeKey(item);
    if (!byKey.has(key)) {
      byKey.set(key, item);
    }
  }

  // Audit log entries take precedence for the initial/creation or same-action record
  // while keeping distinct update_* or archive_class audit events separate.
  for (const item of auditItems) {
    const key = dedupeKey(item);
    if (CREATE_LIKE_TYPES.has(item.activityType)) {
      byKey.set(key, item);
    } else {
      byKey.set(`audit:${item.id}`, item);
    }
  }

  return Array.from(byKey.values()).sort(
    (a, b) => new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime()
  );
}

export function filterTeacherActivities(
  items: TeacherActivityItem[],
  filter: TeacherActivityFilter
): TeacherActivityItem[] {
  const teacherId = (filter.teacherId || "").trim();
  const activityType = (filter.activityType || "").trim();
  const academicYear = (filter.academicYear || "").trim();
  const search = (filter.search || "").trim().toLowerCase();

  let startMs: number | null = null;
  if (filter.startDate && filter.startDate.trim()) {
    const parsed = new Date(`${filter.startDate.trim()}T00:00:00.000Z`).getTime();
    if (!Number.isNaN(parsed)) startMs = parsed;
  }

  let endMs: number | null = null;
  if (filter.endDate && filter.endDate.trim()) {
    const parsed = new Date(`${filter.endDate.trim()}T23:59:59.999Z`).getTime();
    if (!Number.isNaN(parsed)) endMs = parsed;
  }

  return items.filter((item) => {
    if (teacherId && item.teacherId !== teacherId) return false;
    if (activityType && item.activityType !== activityType) return false;
    if (academicYear && item.academicYear !== academicYear) return false;

    const itemMs = new Date(item.timestamp).getTime();
    if (startMs !== null && itemMs < startMs) return false;
    if (endMs !== null && itemMs > endMs) return false;

    if (search) {
      const haystack = [
        item.teacherName,
        item.activityLabel,
        item.subjectName,
        item.courseClassName,
        item.rombelName,
        item.recordTitle,
        item.description,
      ]
        .join(" ")
        .toLowerCase();
      if (!haystack.includes(search)) return false;
    }

    return true;
  });
}
