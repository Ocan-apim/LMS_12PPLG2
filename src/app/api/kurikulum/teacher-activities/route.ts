/* eslint-disable @typescript-eslint/no-explicit-any */
import { NextResponse } from "next/server";
import { connectDB } from "@/lib/mongodb";
import { requireRole } from "@/lib/session";
import {
  AcademicYear,
  Assignment,
  ClassModel,
  ClassPost,
  CourseClass,
  Material,
  Quiz,
  Subject,
  Submission,
  TeacherActivityLog,
  User,
} from "@/models";
import {
  TEACHER_ACTIVITY_LABELS,
  dedupeAndSortTeacherActivities,
  filterTeacherActivities,
  type PureTeacherActivityType,
  type TeacherActivityItem,
} from "@/lib/teacher-activity-pure";

export async function GET(req: Request) {
  const { error } = await requireRole(["kurikulum", "kepsek"]);
  if (error) return error;

  try {
    await connectDB();
    const { searchParams } = new URL(req.url);
    const teacherId = searchParams.get("teacherId") || "";
    const activityType = searchParams.get("activityType") || "";
    const academicYear = searchParams.get("academicYear") || "";
    const startDate = searchParams.get("startDate") || "";
    const endDate = searchParams.get("endDate") || "";
    const search = searchParams.get("search") || "";

    const [
      teachers,
      subjects,
      rombels,
      academicYears,
      auditLogs,
      courseClasses,
      assignments,
      quizzes,
      materials,
      posts,
      gradedSubmissions,
    ] = await Promise.all([
      User.find({ role: "guru", isActive: true })
        .select("_id name nip")
        .sort({ name: 1 })
        .lean(),
      Subject.find({}).select("_id name").lean(),
      ClassModel.find({}).select("_id name academicYear").lean(),
      AcademicYear.find({}).select("name isActive").sort({ name: -1 }).lean(),
      TeacherActivityLog.find({}).sort({ createdAt: -1 }).limit(500).lean(),
      CourseClass.find({})
        .select("_id name teacherId subjectId classRombelId academicYear isArchived archivedAt createdAt")
        .sort({ createdAt: -1 })
        .limit(300)
        .lean(),
      Assignment.find({ isArchived: { $ne: true } })
        .select("_id title type teacherId courseClassId classId createdAt")
        .sort({ createdAt: -1 })
        .limit(300)
        .lean(),
      Quiz.find({})
        .select("_id title teacherId courseClassId createdAt")
        .sort({ createdAt: -1 })
        .limit(300)
        .lean(),
      Material.find({})
        .select("_id title teacherId courseClassId createdAt")
        .sort({ createdAt: -1 })
        .limit(300)
        .lean(),
      ClassPost.find({ type: "announcement" })
        .select("_id title teacherId courseClassId createdAt")
        .sort({ createdAt: -1 })
        .limit(300)
        .lean(),
      Submission.find({ status: "graded", gradedAt: { $ne: null } })
        .select("_id assignmentId quizId courseClassId gradedAt")
        .sort({ gradedAt: -1 })
        .limit(300)
        .lean(),
    ]);

    const teacherMap = new Map<string, { name: string; nip: string }>();
    for (const t of teachers as any[]) {
      teacherMap.set(String(t._id), {
        name: t.name || "Guru",
        nip: t.nip || "",
      });
    }

    const subjectMap = new Map<string, string>();
    for (const s of subjects as any[]) {
      subjectMap.set(String(s._id), s.name || "");
    }

    const rombelMap = new Map<string, { name: string; academicYear: string }>();
    for (const r of rombels as any[]) {
      rombelMap.set(String(r._id), {
        name: r.name || "",
        academicYear: r.academicYear || "",
      });
    }

    const courseClassMap = new Map<
      string,
      {
        name: string;
        teacherId: string;
        subjectId: string;
        subjectName: string;
        rombelId: string;
        rombelName: string;
        academicYear: string;
      }
    >();
    for (const cc of courseClasses as any[]) {
      const subId = cc.subjectId ? String(cc.subjectId) : "";
      const rId = cc.classRombelId ? String(cc.classRombelId) : "";
      const rombelInfo = rId ? rombelMap.get(rId) : undefined;
      courseClassMap.set(String(cc._id), {
        name: cc.name || "Kelas Mapel",
        teacherId: cc.teacherId ? String(cc.teacherId) : "",
        subjectId: subId,
        subjectName: subjectMap.get(subId) || "",
        rombelId: rId,
        rombelName: rombelInfo?.name || "",
        academicYear: cc.academicYear || rombelInfo?.academicYear || "",
      });
    }

    const assignmentMetaMap = new Map<
      string,
      { title: string; type: string; teacherId: string; courseClassId: string; rombelId: string }
    >();
    for (const a of assignments as any[]) {
      assignmentMetaMap.set(String(a._id), {
        title: a.title || "Tugas",
        type: a.type || "tugas",
        teacherId: a.teacherId ? String(a.teacherId) : "",
        courseClassId: a.courseClassId ? String(a.courseClassId) : "",
        rombelId: a.classId ? String(a.classId) : "",
      });
    }

    const quizMetaMap = new Map<
      string,
      { title: string; teacherId: string; courseClassId: string }
    >();
    for (const q of quizzes as any[]) {
      quizMetaMap.set(String(q._id), {
        title: q.title || "Kuis",
        teacherId: q.teacherId ? String(q.teacherId) : "",
        courseClassId: q.courseClassId ? String(q.courseClassId) : "",
      });
    }

    const auditItems: TeacherActivityItem[] = (auditLogs as any[]).map((log) => {
      const actType = log.activityType as PureTeacherActivityType;
      const ccInfo = log.courseClassId ? courseClassMap.get(String(log.courseClassId)) : undefined;
      return {
        id: String(log._id),
        source: "audit_log",
        teacherId: log.teacherId ? String(log.teacherId) : "",
        teacherName:
          log.teacherName || teacherMap.get(String(log.teacherId))?.name || "Guru",
        activityType: actType,
        activityLabel: TEACHER_ACTIVITY_LABELS[actType] || actType,
        subjectId: log.subjectId ? String(log.subjectId) : ccInfo?.subjectId || "",
        subjectName: log.subjectName || ccInfo?.subjectName || "",
        courseClassId: log.courseClassId ? String(log.courseClassId) : "",
        courseClassName: log.courseClassName || ccInfo?.name || "",
        rombelId: log.rombelId ? String(log.rombelId) : ccInfo?.rombelId || "",
        rombelName: log.rombelName || ccInfo?.rombelName || "",
        academicYear: log.academicYear || ccInfo?.academicYear || "",
        recordType: log.recordType,
        recordId: String(log.recordId),
        recordTitle: log.recordTitle || "Aktivitas",
        description: log.description || "",
        timestamp: new Date(log.createdAt).toISOString(),
      };
    });

    const historicalItems: TeacherActivityItem[] = [];

    for (const cc of courseClasses as any[]) {
      const ccId = String(cc._id);
      const tId = cc.teacherId ? String(cc.teacherId) : "";
      const tName = teacherMap.get(tId)?.name || "Guru";
      const subId = cc.subjectId ? String(cc.subjectId) : "";
      const subName = subjectMap.get(subId) || "";
      const rId = cc.classRombelId ? String(cc.classRombelId) : "";
      const rombelInfo = rId ? rombelMap.get(rId) : undefined;
      const year = cc.academicYear || rombelInfo?.academicYear || "";

      historicalItems.push({
        id: `hist-cc-create-${ccId}`,
        source: "historical_record",
        teacherId: tId,
        teacherName: tName,
        activityType: "create_class",
        activityLabel: TEACHER_ACTIVITY_LABELS.create_class,
        subjectId: subId,
        subjectName: subName,
        courseClassId: ccId,
        courseClassName: cc.name || "Kelas Mapel",
        rombelId: rId,
        rombelName: rombelInfo?.name || "",
        academicYear: year,
        recordType: "course_class",
        recordId: ccId,
        recordTitle: cc.name || "Kelas Mapel",
        description: `Membuat kelas mapel "${cc.name || "Kelas Mapel"}"`,
        timestamp: new Date(cc.createdAt).toISOString(),
      });

      if (cc.isArchived && cc.archivedAt) {
        historicalItems.push({
          id: `hist-cc-archive-${ccId}`,
          source: "historical_record",
          teacherId: tId,
          teacherName: tName,
          activityType: "archive_class",
          activityLabel: TEACHER_ACTIVITY_LABELS.archive_class,
          subjectId: subId,
          subjectName: subName,
          courseClassId: ccId,
          courseClassName: cc.name || "Kelas Mapel",
          rombelId: rId,
          rombelName: rombelInfo?.name || "",
          academicYear: year,
          recordType: "course_class",
          recordId: ccId,
          recordTitle: cc.name || "Kelas Mapel",
          description: `Mengarsipkan kelas "${cc.name || "Kelas Mapel"}"`,
          timestamp: new Date(cc.archivedAt).toISOString(),
        });
      }
    }

    for (const a of assignments as any[]) {
      const ccId = a.courseClassId ? String(a.courseClassId) : "";
      const ccInfo = ccId ? courseClassMap.get(ccId) : undefined;
      const rId = a.classId ? String(a.classId) : ccInfo?.rombelId || "";
      const rInfo = rId ? rombelMap.get(rId) : undefined;
      const tId = a.teacherId ? String(a.teacherId) : ccInfo?.teacherId || "";
      const isQuiz = a.type === "kuis";
      const actType: PureTeacherActivityType = isQuiz ? "create_quiz" : "create_assignment";
      historicalItems.push({
        id: `hist-asg-${String(a._id)}`,
        source: "historical_record",
        teacherId: tId,
        teacherName: teacherMap.get(tId)?.name || "Guru",
        activityType: actType,
        activityLabel: TEACHER_ACTIVITY_LABELS[actType],
        subjectId: ccInfo?.subjectId || "",
        subjectName: ccInfo?.subjectName || "",
        courseClassId: ccId,
        courseClassName: ccInfo?.name || "",
        rombelId: rId,
        rombelName: ccInfo?.rombelName || rInfo?.name || "",
        academicYear: ccInfo?.academicYear || rInfo?.academicYear || "",
        recordType: isQuiz ? "quiz" : "assignment",
        recordId: String(a._id),
        recordTitle: a.title || (isQuiz ? "Kuis" : "Tugas"),
        description: `${isQuiz ? "Membuat kuis" : "Membuat tugas"} "${a.title || "-"}"`,
        timestamp: new Date(a.createdAt).toISOString(),
      });
    }

    for (const q of quizzes as any[]) {
      const ccId = q.courseClassId ? String(q.courseClassId) : "";
      const ccInfo = ccId ? courseClassMap.get(ccId) : undefined;
      const tId = q.teacherId ? String(q.teacherId) : ccInfo?.teacherId || "";
      historicalItems.push({
        id: `hist-quiz-${String(q._id)}`,
        source: "historical_record",
        teacherId: tId,
        teacherName: teacherMap.get(tId)?.name || "Guru",
        activityType: "create_quiz",
        activityLabel: TEACHER_ACTIVITY_LABELS.create_quiz,
        subjectId: ccInfo?.subjectId || "",
        subjectName: ccInfo?.subjectName || "",
        courseClassId: ccId,
        courseClassName: ccInfo?.name || "",
        rombelId: ccInfo?.rombelId || "",
        rombelName: ccInfo?.rombelName || "",
        academicYear: ccInfo?.academicYear || "",
        recordType: "quiz",
        recordId: String(q._id),
        recordTitle: q.title || "Kuis",
        description: `Membuat kuis "${q.title || "-"}"`,
        timestamp: new Date(q.createdAt).toISOString(),
      });
    }

    for (const m of materials as any[]) {
      const ccId = m.courseClassId ? String(m.courseClassId) : "";
      const ccInfo = ccId ? courseClassMap.get(ccId) : undefined;
      const tId = m.teacherId ? String(m.teacherId) : ccInfo?.teacherId || "";
      historicalItems.push({
        id: `hist-mat-${String(m._id)}`,
        source: "historical_record",
        teacherId: tId,
        teacherName: teacherMap.get(tId)?.name || "Guru",
        activityType: "upload_material",
        activityLabel: TEACHER_ACTIVITY_LABELS.upload_material,
        subjectId: ccInfo?.subjectId || "",
        subjectName: ccInfo?.subjectName || "",
        courseClassId: ccId,
        courseClassName: ccInfo?.name || "",
        rombelId: ccInfo?.rombelId || "",
        rombelName: ccInfo?.rombelName || "",
        academicYear: ccInfo?.academicYear || "",
        recordType: "material",
        recordId: String(m._id),
        recordTitle: m.title || "Materi",
        description: `Mengunggah materi "${m.title || "-"}"`,
        timestamp: new Date(m.createdAt).toISOString(),
      });
    }

    for (const p of posts as any[]) {
      const ccId = p.courseClassId ? String(p.courseClassId) : "";
      const ccInfo = ccId ? courseClassMap.get(ccId) : undefined;
      const tId = p.teacherId ? String(p.teacherId) : ccInfo?.teacherId || "";
      historicalItems.push({
        id: `hist-post-${String(p._id)}`,
        source: "historical_record",
        teacherId: tId,
        teacherName: teacherMap.get(tId)?.name || "Guru",
        activityType: "create_post",
        activityLabel: TEACHER_ACTIVITY_LABELS.create_post,
        subjectId: ccInfo?.subjectId || "",
        subjectName: ccInfo?.subjectName || "",
        courseClassId: ccId,
        courseClassName: ccInfo?.name || "",
        rombelId: ccInfo?.rombelId || "",
        rombelName: ccInfo?.rombelName || "",
        academicYear: ccInfo?.academicYear || "",
        recordType: "post",
        recordId: String(p._id),
        recordTitle: p.title || "Pengumuman Kelas",
        description: `Membuat pengumuman "${p.title || "Pengumuman Kelas"}"`,
        timestamp: new Date(p.createdAt).toISOString(),
      });
    }

    for (const s of gradedSubmissions as any[]) {
      const asgMeta = s.assignmentId ? assignmentMetaMap.get(String(s.assignmentId)) : undefined;
      const qMeta = s.quizId ? quizMetaMap.get(String(s.quizId)) : undefined;
      const ccId = s.courseClassId
        ? String(s.courseClassId)
        : asgMeta?.courseClassId || qMeta?.courseClassId || "";
      const ccInfo = ccId ? courseClassMap.get(ccId) : undefined;
      const tId = asgMeta?.teacherId || qMeta?.teacherId || ccInfo?.teacherId || "";
      if (!tId) continue;
      const refTitle = asgMeta?.title || qMeta?.title || "Penugasan";
      // Never expose student identity, answers, files, or private feedback to Kurikulum
      historicalItems.push({
        id: `hist-sub-${String(s._id)}`,
        source: "historical_record",
        teacherId: tId,
        teacherName: teacherMap.get(tId)?.name || "Guru",
        activityType: "grade_submission",
        activityLabel: TEACHER_ACTIVITY_LABELS.grade_submission,
        subjectId: ccInfo?.subjectId || "",
        subjectName: ccInfo?.subjectName || "",
        courseClassId: ccId,
        courseClassName: ccInfo?.name || "",
        rombelId: ccInfo?.rombelId || asgMeta?.rombelId || "",
        rombelName: ccInfo?.rombelName || "",
        academicYear: ccInfo?.academicYear || "",
        recordType: "submission",
        recordId: String(s._id),
        recordTitle: refTitle,
        description: `Menilai submisi pada "${refTitle}"`,
        timestamp: new Date(s.gradedAt).toISOString(),
      });
    }

    const merged = dedupeAndSortTeacherActivities(auditItems, historicalItems);
    const filtered = filterTeacherActivities(merged, {
      teacherId,
      activityType,
      academicYear,
      startDate,
      endDate,
      search,
    });

    const yearSet = new Set<string>();
    for (const ay of academicYears as any[]) {
      if (ay?.name) yearSet.add(String(ay.name));
    }
    for (const item of merged) {
      if (item.academicYear) yearSet.add(item.academicYear);
    }

    const auditLoggedCount = filtered.filter((i) => i.source === "audit_log").length;
    const historicalRecordCount = filtered.filter(
      (i) => i.source === "historical_record"
    ).length;
    const distinctTeachers = new Set(filtered.map((i) => i.teacherId).filter(Boolean)).size;

    return NextResponse.json({
      success: true,
      data: {
        activities: filtered.slice(0, 250),
        totalFiltered: filtered.length,
        totalAll: merged.length,
        summary: {
          total: filtered.length,
          auditLoggedCount,
          historicalRecordCount,
          distinctTeachers,
        },
        filters: {
          teachers: (teachers as any[]).map((t) => ({
            id: String(t._id),
            name: t.name || "Guru",
            nip: t.nip || "",
          })),
          academicYears: Array.from(yearSet).sort().reverse(),
          activityTypes: Object.entries(TEACHER_ACTIVITY_LABELS).map(([value, label]) => ({
            value,
            label,
          })),
        },
        integrityNote:
          "Riwayat bertanda Log Audit dicatat otomatis saat guru melakukan aksi setelah sistem audit diaktifkan. Catatan bertanda Catatan Historis diambil dari rekaman tugas, kuis, materi, pengumuman, kelas, dan tanggal penilaian yang sudah tersimpan di database—riwayat suntingan lama yang tidak pernah tercatat tidak dibuat-buat.",
      },
    });
  } catch (err: unknown) {
    const message =
      err instanceof Error ? err.message : "Gagal memuat riwayat aktivitas guru";
    return NextResponse.json({ success: false, message }, { status: 500 });
  }
}
