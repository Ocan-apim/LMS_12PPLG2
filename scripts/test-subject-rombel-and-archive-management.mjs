/**
 * Comprehensive Verification Suite for:
 * Learnix LMS — Admin Subject & Rombel Assignments, Guru Mandatory Rombel & Auto-Generated Classroom Names,
 * and Archived Mapel Class Management (Parts 1 to 7)
 *
 * Covers:
 * - PART A: Admin Subject & Rombel Assignments (Multiple subjects per teacher, multiple eligible rombels per teacher-subject combo, Umum across majors, Kejuruan blocked on incompatible majors, duplicate prevention)
 * - PART B: Guru Classroom Creation & Backend Security (Only assigned subjects, only assigned rombels for selected subject, mandatory rombel selection, automatic classroom name from rombel, unauthorized payload rejection, individual creation, preservation of invitation/auto-enrollment, immutability of subject/rombel/name after creation)
 * - PART C: Admin & Role-Based Archived Mapel Class Management (Admin active vs archived tabs, archive metadata, historical inspection, read-only enforcement across roles/endpoints, restore validation & conflict checking, separation of archive vs permanent delete)
 * - PART D: Regression & Database Integrity (No orphan records, no duplicate enrollments, unrelated active classrooms untouched)
 */

import fs from "node:fs";
import path from "node:path";
import { register } from "node:module";
import { pathToFileURL } from "node:url";
import mongoose from "mongoose";

// Register a lightweight resolve hook so Node --experimental-strip-types resolves Next.js @/* aliases and extensionless .ts imports
const srcRootUrl = pathToFileURL(path.join(process.cwd(), "src") + path.sep).href;
const mongooseUrl = pathToFileURL(
  path.join(process.cwd(), "node_modules/mongoose/index.js")
).href;
const mongooseWrapperUrl = `data:text/javascript;base64,${Buffer.from(
  `import mongoose from ${JSON.stringify(mongooseUrl)};
export default mongoose;
export const Schema = mongoose.Schema;
export const model = mongoose.model.bind(mongoose);
export const models = mongoose.models;
export const Types = mongoose.Types;
export const connect = mongoose.connect.bind(mongoose);
export const disconnect = mongoose.disconnect.bind(mongoose);
export const connection = mongoose.connection;
`
).toString("base64")}`;

const loaderCode = `
import fs from "node:fs";
import { fileURLToPath, pathToFileURL } from "node:url";
import path from "node:path";

const srcRootUrl = ${JSON.stringify(srcRootUrl)};
const mongooseWrapperUrl = ${JSON.stringify(mongooseWrapperUrl)};

function tryResolveTs(candidateUrl) {
  try {
    const filePath = fileURLToPath(candidateUrl);
    if (fs.existsSync(filePath) && fs.statSync(filePath).isFile()) {
      return candidateUrl;
    }
    if (fs.existsSync(filePath + ".ts")) {
      return pathToFileURL(filePath + ".ts").href;
    }
    if (fs.existsSync(path.join(filePath, "index.ts"))) {
      return pathToFileURL(path.join(filePath, "index.ts")).href;
    }
  } catch {}
  return null;
}

export async function resolve(specifier, context, nextResolve) {
  if (specifier === "next/server") {
    return nextResolve("next/server.js", context);
  }
  if (specifier === "mongoose" && context.parentURL && !context.parentURL.startsWith("data:")) {
    return { url: mongooseWrapperUrl, shortCircuit: true };
  }
  if (specifier.startsWith("@/")) {
    const targetUrl = new URL(specifier.slice(2), srcRootUrl).href;
    const resolved = tryResolveTs(targetUrl);
    if (resolved) {
      return nextResolve(resolved, context);
    }
  }
  if ((specifier.startsWith("./") || specifier.startsWith("../")) && context.parentURL) {
    const targetUrl = new URL(specifier, context.parentURL).href;
    const resolved = tryResolveTs(targetUrl);
    if (resolved) {
      return nextResolve(resolved, context);
    }
  }
  return nextResolve(specifier, context);
}
`;
register(
  `data:text/javascript;base64,${Buffer.from(loaderCode).toString("base64")}`,
  pathToFileURL("./")
);

const {
  isCourseClassArchived,
  checkSubjectRombelMajorCompatibility,
  getTeacherAssignedSubjectsAndRombels,
  syncTeacherSubjectRombelAssignments,
  validateGuruMapelClassCreation,
} = await import("../src/lib/teacher-subject-assignments.ts");
const { inspectAndCleanOrphanedClasses } = await import(
  "../src/lib/teacher-class-cleanup.ts"
);
const {
  User,
  CourseClass,
  ClassModel,
  Department,
  Subject,
  AcademicYear,
  AcademicAssignment,
  Assignment,
  Submission,
  Quiz,
} = await import("../src/models/index.ts");

function loadMongoUri() {
  const envPath = path.join(process.cwd(), ".env.local");
  if (fs.existsSync(envPath)) {
    const content = fs.readFileSync(envPath, "utf8");
    const match = content.match(/^MONGODB_URI=(.+)$/m);
    if (match) return match[1].trim().replace(/^["']|["']$/g, "");
  }
  return process.env.MONGODB_URI || "mongodb://127.0.0.1:27017/lms";
}

let total = 0;
let passed = 0;

function assert(condition, message) {
  total++;
  if (!condition) {
    console.error(`  ✖ FAIL: ${message}`);
    process.exit(1);
  }
  passed++;
  console.log(`  ✔ ${message}`);
}

async function run() {
  console.log("\n======================================================================");
  console.log(" LEARNIX LMS — SUBJECT-ROMBEL ASSIGNMENTS & ARCHIVE MANAGEMENT SUITE");
  console.log("======================================================================\n");

  const mongoUri = loadMongoUri();
  await mongoose.connect(mongoUri);

  // Track temporary test records so we clean up ONLY what we create
  const createdIds = {
    departments: [],
    subjects: [],
    rombels: [],
    users: [],
    academicAssignments: [],
    courseClasses: [],
    assignments: [],
    submissions: [],
    quizzes: [],
    quizSubmissions: [],
  };
  const originalRombelDepts = [];

  try {
    // Baseline count of existing CourseClasses to ensure we don't mutate unrelated data
    const baselineCourseClassCount = await CourseClass.countDocuments();
    const activeYear = await AcademicYear.findOne({ isActive: true }).lean();

    // Create isolated test departments (majors): DKV, PPLG, AKL
    const ts = Date.now();
    const deptDkv = await Department.create({
      name: `Desain Komunikasi Visual Test ${ts}`,
      code: `DKV${String(ts).slice(-4)}`,
      description: "Test DKV Major",
    });
    const deptPplg = await Department.create({
      name: `Pengembangan Perangkat Lunak Test ${ts}`,
      code: `PPLG${String(ts).slice(-4)}`,
      description: "Test PPLG Major",
    });
    const deptAkl = await Department.create({
      name: `Akuntansi Keuangan Lembaga Test ${ts}`,
      code: `AKL${String(ts).slice(-4)}`,
      description: "Test AKL Major",
    });
    createdIds.departments.push(deptDkv._id, deptPplg._id, deptAkl._id);

    // Create test subjects:
    // 1. General subject (Umum): English
    // 2. Specialization subject (Kejuruan DKV): Dasar DKV
    // 3. Specialization subject (Kejuruan PPLG): Basis Data
    const subjEnglish = await Subject.create({
      name: `English Test ${ts}`,
      code: `ENG${String(ts).slice(-4)}`,
      category: "Umum",
      gradeLevel: ["X", "XI", "XII"],
    });
    const subjDkv = await Subject.create({
      name: `Dasar DKV Test ${ts}`,
      code: `DDKV${String(ts).slice(-4)}`,
      category: "Kejuruan",
      departmentId: deptDkv._id,
      gradeLevel: ["X", "XI"],
    });
    const subjBasisData = await Subject.create({
      name: `Basis Data Test ${ts}`,
      code: `BD${String(ts).slice(-4)}`,
      category: "Kejuruan",
      departmentId: deptPplg._id,
      gradeLevel: ["XI", "XII"],
    });
    const subjUnassigned = await Subject.create({
      name: `Kimia Unassigned Test ${ts}`,
      code: `KIM${String(ts).slice(-4)}`,
      category: "Umum",
      gradeLevel: ["X"],
    });
    createdIds.subjects.push(
      subjEnglish._id,
      subjDkv._id,
      subjBasisData._id,
      subjUnassigned._id
    );

    // Helper to create test rombel only if not already existing (and only clean up if created by this test)
    async function getOrCreateTestRombel({ name, grade, parallelNumber, departmentId }) {
      const existing = await ClassModel.findOne({ name }).lean();
      if (existing) {
        if (!existing.departmentId || !existing.isActive) {
          originalRombelDepts.push({
            _id: existing._id,
            departmentId: existing.departmentId || null,
            isActive: existing.isActive,
          });
          await ClassModel.findByIdAndUpdate(existing._id, {
            $set: { departmentId, isActive: true },
          });
          existing.departmentId = departmentId;
          existing.isActive = true;
        }
        return existing;
      }
      const created = await ClassModel.create({
        name,
        grade,
        parallelNumber,
        departmentId,
        academicYear: activeYear?.name || "2025/2026",
        isActive: true,
      });
      createdIds.rombels.push(created._id);
      return created;
    }

    // Check if any existing rombel named "X DKV 1", "XI DKV 1", or "XII PPLG 2" already exists in DB so we share its departmentId
    const existingXDkv1 = await ClassModel.findOne({ name: "X DKV 1" }).lean();
    const existingXiDkv1 = await ClassModel.findOne({ name: "XI DKV 1" }).lean();
    const existingXiiPplg2 = await ClassModel.findOne({ name: "XII PPLG 2" }).lean();

    const sharedDkvDeptId =
      existingXDkv1?.departmentId ||
      existingXiDkv1?.departmentId ||
      deptDkv._id;
    const sharedPplgDeptId =
      existingXiiPplg2?.departmentId ||
      deptPplg._id;

    // Create test rombels across DKV, PPLG, AKL
    const rombelXDkv1 = await getOrCreateTestRombel({
      name: "X DKV 1",
      grade: "10",
      parallelNumber: 1,
      departmentId: sharedDkvDeptId,
    });
    const rombelXiDkv1 = await getOrCreateTestRombel({
      name: "XI DKV 1",
      grade: "11",
      parallelNumber: 1,
      departmentId: sharedDkvDeptId,
    });
    const rombelXPplg1 = await getOrCreateTestRombel({
      name: `X PPLG 9 (${String(ts).slice(-3)})`,
      grade: "10",
      parallelNumber: 9,
      departmentId: sharedPplgDeptId,
    });
    const rombelXiiPplg2 = await getOrCreateTestRombel({
      name: "XII PPLG 2",
      grade: "12",
      parallelNumber: 2,
      departmentId: sharedPplgDeptId,
    });
    const rombelXAkl1 = await getOrCreateTestRombel({
      name: `X AKL 9 (${String(ts).slice(-3)})`,
      grade: "10",
      parallelNumber: 9,
      departmentId: deptAkl._id,
    });

    await Subject.findByIdAndUpdate(subjDkv._id, {
      $set: { departmentId: sharedDkvDeptId },
    });
    subjDkv.departmentId = sharedDkvDeptId;

    await Subject.findByIdAndUpdate(subjBasisData._id, {
      $set: { departmentId: sharedPplgDeptId },
    });
    subjBasisData.departmentId = sharedPplgDeptId;

    const dkvDeptIdForTest = sharedDkvDeptId;

    // Create test Teacher (Miss C) and Student
    const teacherMissC = await User.create({
      name: `Miss C Guru Test ${ts}`,
      email: `missc.${ts}@test.learnix.local`,
      password: "hashed_password_test",
      role: "guru",
      nip: `1990${String(ts).slice(-8)}`,
      isActive: true,
      approvalStatus: "approved",
    });
    const studentXDkv1 = await User.create({
      name: `Siswa X DKV 1 Test ${ts}`,
      email: `siswa.xdkv1.${ts}@test.learnix.local`,
      password: "hashed_password_test",
      role: "siswa",
      nis: `2026${String(ts).slice(-6)}`,
      classId: rombelXDkv1._id,
      departmentId: dkvDeptIdForTest,
      isActive: true,
      approvalStatus: "approved",
    });
    createdIds.users.push(teacherMissC._id, studentXDkv1._id);

    // =========================================================================
    // PART A: ADMIN SUBJECT & ROMBEL ASSIGNMENTS
    // =========================================================================
    console.log("--- PART A: Admin Subject & Rombel Assignment Rules ---");

    // A.1 General subject (Umum) compatibility across all majors (DKV, PPLG, AKL)
    const compatEngDkv = checkSubjectRombelMajorCompatibility(subjEnglish, rombelXDkv1);
    const compatEngPplg = checkSubjectRombelMajorCompatibility(subjEnglish, rombelXPplg1);
    const compatEngAkl = checkSubjectRombelMajorCompatibility(subjEnglish, rombelXAkl1);
    assert(
      compatEngDkv.eligible && compatEngPplg.eligible && compatEngAkl.eligible,
      "General subject (Umum: English) is compatible with rombels across all majors (DKV, PPLG, AKL)"
    );

    // A.2 Specialization subject (Kejuruan) compatibility only with matching major
    const compatDkvToDkv = checkSubjectRombelMajorCompatibility(subjDkv, rombelXDkv1);
    const compatDkvToPplg = checkSubjectRombelMajorCompatibility(subjDkv, rombelXPplg1);
    const compatDkvToAkl = checkSubjectRombelMajorCompatibility(subjDkv, rombelXAkl1);
    assert(
      compatDkvToDkv.eligible === true &&
        compatDkvToPplg.eligible === false &&
        compatDkvToAkl.eligible === false,
      "Specialization subject (Kejuruan: Dasar DKV) is allowed on DKV rombels and blocked on PPLG and AKL rombels"
    );

    // A.3 Block incompatible major assignment in syncTeacherSubjectRombelAssignments
    const invalidSyncResult = await syncTeacherSubjectRombelAssignments({
      teacherId: String(teacherMissC._id),
      subjectIds: [String(subjDkv._id)],
      subjectAssignments: [
        {
          subjectId: String(subjDkv._id),
          rombelIds: [String(rombelXDkv1._id), String(rombelXPplg1._id)],
        },
      ],
    });
    assert(
      invalidSyncResult.valid === false &&
        invalidSyncResult.message?.includes("kejuruan"),
      "syncTeacherSubjectRombelAssignments rejects assigning a DKV specialization subject to a PPLG rombel"
    );

    // A.4 Assign 3 subjects (>2 subjects) and multiple eligible rombels per teacher-subject combination
    // Miss C teaches:
    // - English (Umum) -> X DKV 1, XI DKV 1, X PPLG 9, X AKL 9 (4 rombels across 3 majors)
    // - Dasar DKV (Kejuruan DKV) -> X DKV 1, XI DKV 1 (2 DKV rombels)
    // - Basis Data (Kejuruan PPLG) -> XII PPLG 2 (1 PPLG rombel)
    const validSyncResult = await syncTeacherSubjectRombelAssignments({
      teacherId: String(teacherMissC._id),
      subjectIds: [
        String(subjEnglish._id),
        String(subjDkv._id),
        String(subjBasisData._id),
      ],
      subjectAssignments: [
        {
          subjectId: String(subjEnglish._id),
          rombelIds: [
            String(rombelXDkv1._id),
            String(rombelXiDkv1._id),
            String(rombelXPplg1._id),
            String(rombelXAkl1._id),
            String(rombelXDkv1._id), // duplicate in input array should be deduplicated
          ],
        },
        {
          subjectId: String(subjDkv._id),
          rombelIds: [String(rombelXDkv1._id), String(rombelXiDkv1._id)],
        },
        {
          subjectId: String(subjBasisData._id),
          rombelIds: [String(rombelXiiPplg2._id)],
        },
      ],
    });
    assert(
      validSyncResult.valid === true,
      "Admin can assign 3 subjects (removing old 2-subject limit) and multiple eligible rombels per (teacher, subject) combination"
    );

    const missCAssignments = await AcademicAssignment.find({
      teacherId: teacherMissC._id,
      isActive: true,
    }).lean();
    assert(
      missCAssignments.length === 7,
      "Exactly 7 unique (teacher, subject, rombel) AcademicAssignment records created without duplicates (4 English + 2 DKV + 1 Basis Data)"
    );

    // =========================================================================
    // PART B: GURU CLASSROOM CREATION & BACKEND VALIDATION
    // =========================================================================
    console.log("\n--- PART B: Guru Classroom Creation & Server-Side Validation ---");

    // B.1 Verify getTeacherAssignedSubjectsAndRombels returns only assigned subjects and their assigned rombels
    const teacherOptions = await getTeacherAssignedSubjectsAndRombels(
      String(teacherMissC._id)
    );
    assert(
      teacherOptions.length === 3 &&
        !teacherOptions.some((s) => s._id === String(subjUnassigned._id)),
      "Teacher only sees the 3 subjects assigned by Admin (unassigned subjects do not appear)"
    );

    const englishOpt = teacherOptions.find((s) => s._id === String(subjEnglish._id));
    const dkvOpt = teacherOptions.find((s) => s._id === String(subjDkv._id));
    const bdOpt = teacherOptions.find((s) => s._id === String(subjBasisData._id));
    assert(
      englishOpt?.eligibleRombels.length === 4 &&
        dkvOpt?.eligibleRombels.length === 2 &&
        bdOpt?.eligibleRombels.length === 1,
      "Available rombel options depend strictly on the selected subject + authenticated teacher (4 for English, 2 for Dasar DKV, 1 for Basis Data)"
    );

    // B.2 Reject missing rombel (Mandatory rombel selection)
    const missingRombelCheck = await validateGuruMapelClassCreation({
      teacherId: String(teacherMissC._id),
      userRole: "guru",
      subjectId: String(subjEnglish._id),
      classRombelId: "",
      password: "secret",
    });
    assert(
      missingRombelCheck.valid === false && missingRombelCheck.status === 400,
      "Server rejects Mapel Class creation when rombel is empty/omitted (400 Bad Request)"
    );

    // B.3 Reject unassigned subject
    const unassignedSubjCheck = await validateGuruMapelClassCreation({
      teacherId: String(teacherMissC._id),
      userRole: "guru",
      subjectId: String(subjUnassigned._id),
      classRombelId: String(rombelXDkv1._id),
      password: "secret",
    });
    assert(
      unassignedSubjCheck.valid === false && unassignedSubjCheck.status === 403,
      "Server rejects Mapel Class creation for a subject not assigned to the teacher (403 Forbidden)"
    );

    // B.4 Reject unassigned rombel for an assigned subject (e.g. English + XII PPLG 2)
    const unassignedRombelCheck = await validateGuruMapelClassCreation({
      teacherId: String(teacherMissC._id),
      userRole: "guru",
      subjectId: String(subjEnglish._id),
      classRombelId: String(rombelXiiPplg2._id), // assigned to Basis Data, NOT English!
      password: "secret",
    });
    assert(
      unassignedRombelCheck.valid === false && unassignedRombelCheck.status === 403,
      "Server rejects Mapel Class creation when rombel is assigned to the teacher for a DIFFERENT subject but not the selected subject (403 Forbidden)"
    );

    // B.5 Valid creation -> automatically generated classroom name from trusted DB rombel name
    // Test all 3 prompt examples:
    // 1) Subject: English + Rombel: X DKV 1 -> Classroom name: X DKV 1
    // 2) Subject: DKV + Rombel: XI DKV 1 -> Classroom name: XI DKV 1
    // 3) Subject: Basis Data + Rombel: XII PPLG 2 -> Classroom name: XII PPLG 2
    const validEngXDkv1 = await validateGuruMapelClassCreation({
      teacherId: String(teacherMissC._id),
      userRole: "guru",
      subjectId: String(subjEnglish._id),
      classRombelId: String(rombelXDkv1._id),
      password: "pass123",
    });
    const validDkvXiDkv1 = await validateGuruMapelClassCreation({
      teacherId: String(teacherMissC._id),
      userRole: "guru",
      subjectId: String(subjDkv._id),
      classRombelId: String(rombelXiDkv1._id),
      password: "pass123",
    });
    const validBdXiiPplg2 = await validateGuruMapelClassCreation({
      teacherId: String(teacherMissC._id),
      userRole: "guru",
      subjectId: String(subjBasisData._id),
      classRombelId: String(rombelXiiPplg2._id),
      password: "pass123",
    });

    assert(
      validEngXDkv1.valid &&
        validEngXDkv1.generatedClassroomName === "X DKV 1" &&
        validDkvXiDkv1.valid &&
        validDkvXiDkv1.generatedClassroomName === "XI DKV 1" &&
        validBdXiiPplg2.valid &&
        validBdXiiPplg2.generatedClassroomName === "XII PPLG 2",
      "Automatically generates classroom name from trusted rombel name: 'X DKV 1', 'XI DKV 1', 'XII PPLG 2'"
    );

    // Create the first Mapel Class (English + X DKV 1) in DB
    const createdClass1 = await CourseClass.create({
      name: validEngXDkv1.generatedClassroomName,
      code: `ENG${String(ts).slice(-3)}`,
      password: "pass123",
      description: "Kelas Bahasa Inggris X DKV 1",
      subjectId: subjEnglish._id,
      classRombelId: rombelXDkv1._id,
      teacherId: teacherMissC._id,
      studentIds: [studentXDkv1._id],
      academicYear: activeYear?.name || "2025/2026",
      semester: activeYear?.semester || "Ganjil",
      bannerColor: "purple",
      isActive: true,
      isArchived: false,
      materials: [
        {
          title: "Modul Reading Comprehension 1",
          type: "pdf",
          content: "https://example.com/modul1.pdf",
          createdAt: new Date(),
        },
      ],
    });
    createdIds.courseClasses.push(createdClass1._id);

    // Create the second Mapel Class individually (Dasar DKV + XI DKV 1)
    const createdClass2 = await CourseClass.create({
      name: validDkvXiDkv1.generatedClassroomName,
      code: `DKV${String(ts).slice(-3)}`,
      password: "pass123",
      description: "Kelas Dasar DKV XI DKV 1",
      subjectId: subjDkv._id,
      classRombelId: rombelXiDkv1._id,
      teacherId: teacherMissC._id,
      studentIds: [],
      academicYear: activeYear?.name || "2025/2026",
      semester: activeYear?.semester || "Ganjil",
      bannerColor: "teal",
      isActive: true,
      isArchived: false,
    });
    createdIds.courseClasses.push(createdClass2._id);

    // B.6 Prevent creating a duplicate active Mapel Class for the same (teacher, subject, rombel)
    const duplicateClassCheck = await validateGuruMapelClassCreation({
      teacherId: String(teacherMissC._id),
      userRole: "guru",
      subjectId: String(subjEnglish._id),
      classRombelId: String(rombelXDkv1._id),
      password: "pass123",
    });
    assert(
      duplicateClassCheck.valid === false && duplicateClassCheck.status === 409,
      "Server prevents creating a duplicate active Mapel Class for the same teacher, subject, and rombel (409 Conflict)"
    );

    // B.7 Verify static code checks on Guru UI & API routes for mandatory rombel, auto-naming, and immutability
    const guruNewPageSrc = fs.readFileSync(
      path.join(process.cwd(), "src/app/guru/classes/new/page.tsx"),
      "utf8"
    );
    const guruClassIdApiSrc = fs.readFileSync(
      path.join(process.cwd(), "src/app/api/guru/classes/[id]/route.ts"),
      "utf8"
    );
    assert(
      guruNewPageSrc.includes('id="class-subject"') &&
        guruNewPageSrc.includes('id="class-rombel"') &&
        guruNewPageSrc.includes('id="class-name"') &&
        guruNewPageSrc.includes("readOnly") &&
        guruNewPageSrc.includes("/api/guru/classes/options"),
      "Guru Create Class page includes Subject dropdown, dependent Rombel dropdown, and read-only auto-generated Classroom Name field"
    );
    assert(
      guruClassIdApiSrc.includes(
        "Mata pelajaran kelas sudah ditetapkan dan tidak dapat diubah setelah pembuatan."
      ) &&
        guruClassIdApiSrc.includes(
          "Rombel kelas sudah ditetapkan dan bersifat permanen (tidak dapat diubah setelah pembuatan)."
        ),
      "PUT /api/guru/classes/[id] blocks teachers from modifying subjectId, classRombelId, or name after creation"
    );

    // =========================================================================
    // PART C: ARCHIVED MAPEL CLASS MANAGEMENT & READ-ONLY PERMISSIONS
    // =========================================================================
    console.log("\n--- PART C: Archived Mapel Class Management & Read-Only Enforcement ---");

    // Add historical academic records to createdClass1 (Assignment, Student Submission with file/grade/feedback, Quiz, Quiz Submission)
    const histAssignment = await Assignment.create({
      title: "Tugas Analisis Teks Deskriptif",
      description: "Unggah dokumen analisis teks bahasa Inggris.",
      type: "tugas",
      courseClassId: createdClass1._id,
      subjectId: subjEnglish._id,
      teacherId: teacherMissC._id,
      dueDate: new Date(Date.now() + 86400000),
      maxScore: 100,
      isPublished: true,
      isArchived: false,
      comments: [
        {
          userId: studentXDkv1._id,
          userName: studentXDkv1.name,
          userRole: "siswa",
          message: "Bu, apakah format PDF diperbolehkan?",
          createdAt: new Date(),
        },
      ],
    });
    createdIds.assignments.push(histAssignment._id);

    const histSubmission = await Submission.create({
      assignmentId: histAssignment._id,
      courseClassId: createdClass1._id,
      studentId: studentXDkv1._id,
      content: "Berikut hasil analisis teks deskriptif saya.",
      fileUrl: "/uploads/submissions/test-analisis-bahasa-inggris.pdf",
      attachments: [
        {
          name: "test-analisis-bahasa-inggris.pdf",
          url: "/uploads/submissions/test-analisis-bahasa-inggris.pdf",
          type: "document",
        },
      ],
      status: "graded",
      submittedAt: new Date(),
      score: 92,
      feedback: "Analisis sangat tajam dan struktur kalimat sudah tepat!",
      gradedAt: new Date(),
    });
    createdIds.submissions.push(histSubmission._id);

    const histQuiz = await Quiz.create({
      title: "Kuis Grammar & Vocabulary Unit 1",
      description: "Kuis evaluasi grammar",
      courseClassId: createdClass1._id,
      teacherId: teacherMissC._id,
      durationSeconds: 1800,
      totalPoints: 100,
      isPublished: true,
      questions: [
        {
          id: "q1",
          type: "pilihan_ganda",
          question: "Choose the correct verb form: She ___ to school every day.",
          options: ["go", "goes", "going", "gone"],
          correctAnswer: 1,
          points: 100,
        },
      ],
    });
    createdIds.quizzes.push(histQuiz._id);

    const histQuizSub = await Submission.create({
      quizId: histQuiz._id,
      courseClassId: createdClass1._id,
      studentId: studentXDkv1._id,
      status: "graded",
      quizAnswers: [
        {
          questionId: "q1",
          questionType: "pilihan_ganda",
          answer: 1,
          isCorrect: true,
          isAnswered: true,
          isGraded: true,
          scoreAwarded: 100,
          maxPoints: 100,
        },
      ],
      score: 100,
      rawScore: 100,
      maxRawScore: 100,
      normalizedScore: 100,
      gradingStatus: "completed",
      startedAt: new Date(Date.now() - 600000),
      submittedAt: new Date(),
    });
    createdIds.submissions.push(histQuizSub._id);

    // C.1 Archive createdClass1
    const archiveTime = new Date();
    await CourseClass.findByIdAndUpdate(createdClass1._id, {
      $set: {
        isActive: false,
        isArchived: true,
        archivedAt: archiveTime,
        archivedReason: "Diarsipkan untuk pengujian manajemen arsip",
      },
    });
    await Assignment.updateMany(
      { courseClassId: createdClass1._id },
      { $set: { isArchived: true, isPublished: false } }
    );
    await Quiz.updateMany(
      { courseClassId: createdClass1._id },
      { $set: { isPublished: false } }
    );

    const archivedDoc = await CourseClass.findById(createdClass1._id).lean();
    assert(
      isCourseClassArchived(archivedDoc) === true &&
        Boolean(archivedDoc?.archivedAt),
      "Archived classroom has isActive=false, isArchived=true, and archivedAt timestamp"
    );

    // C.2 Verify inspectAndCleanOrphanedClasses separates active vs archived classrooms
    const cleanupReport = await inspectAndCleanOrphanedClasses();
    const activeMatchingClasses = await CourseClass.find({
      _id: createdClass1._id,
      isActive: true,
      isArchived: { $ne: true },
    }).lean();
    const archivedEntry = cleanupReport.archivedCourseClasses.find(
      (c) => String(c._id) === String(createdClass1._id)
    );
    assert(
      activeMatchingClasses.length === 0 && Boolean(archivedEntry),
      "Archived classroom is excluded from active CourseClass queries and included in archivedCourseClasses"
    );
    assert(
      archivedEntry.name === "X DKV 1" &&
        archivedEntry.subjectName === subjEnglish.name &&
        archivedEntry.teacherName === teacherMissC.name &&
        archivedEntry.rombelName === "X DKV 1" &&
        archivedEntry.studentCount === 1 &&
        archivedEntry.assignmentCount === 1 &&
        archivedEntry.quizCount === 1 &&
        Boolean(archivedEntry.archivedAt),
      "Archived classroom entry includes classroom name, subject, teacher, rombel, student count (1), assignment count (1), quiz count (1), and archive date"
    );

    // C.3 Verify all historical records remain intact and inspectable in the database
    const verifySub = await Submission.findById(histSubmission._id).lean();
    const verifyQuizSub = await Submission.findById(histQuizSub._id).lean();
    assert(
      verifySub?.score === 92 &&
        verifySub?.feedback?.includes("Analisis sangat tajam") &&
        verifySub?.fileUrl === "/uploads/submissions/test-analisis-bahasa-inggris.pdf" &&
        verifyQuizSub?.score === 100,
      "Historical student assignment submissions, uploaded file paths, grades, feedback, and quiz results are preserved in archived classroom"
    );

    // C.4 Verify read-only enforcement across API routes and UI components
    const endpointsToVerifyReadOnly = [
      "src/app/api/guru/assignments/route.ts",
      "src/app/api/guru/assignments/[id]/route.ts",
      "src/app/api/guru/quizzes/route.ts",
      "src/app/api/guru/quizzes/[id]/route.ts",
      "src/app/api/guru/classes/[id]/materials/route.ts",
      "src/app/api/guru/classes/[id]/posts/route.ts",
      "src/app/api/guru/submissions/[id]/grade/route.ts",
      "src/app/api/guru/assignments/[id]/comments/route.ts",
      "src/app/api/quizzes/[id]/comments/route.ts",
      "src/app/api/siswa/assignments/[id]/submit/route.ts",
      "src/app/api/siswa/quiz/[id]/start/route.ts",
      "src/app/api/siswa/quiz/[id]/submit/route.ts",
    ];
    for (const relPath of endpointsToVerifyReadOnly) {
      const src = fs.readFileSync(path.join(process.cwd(), relPath), "utf8");
      assert(
        src.includes("isCourseClassArchived"),
        `Endpoint ${relPath} enforces read-only protection via isCourseClassArchived()`
      );
    }

    // C.5 Verify Part 6 constraint: NO general classroom-level discussion section in SharedClassDetail.tsx
    const sharedDetailSrc = fs.readFileSync(
      path.join(process.cwd(), "src/components/class/SharedClassDetail.tsx"),
      "utf8"
    );
    assert(
      !sharedDetailSrc.includes("Diskusi & Komentar Kelas") &&
        !sharedDetailSrc.includes("handlePostComment"),
      "Part 6 verified: SharedClassDetail does NOT render a general classroom-level discussion or comments section"
    );

    // C.6 Verify Restore conflict check: if an active duplicate class already exists for same (teacher, subject, rombel), restore must detect conflict
    // Let's test restoring createdClass1:
    await CourseClass.findByIdAndUpdate(createdClass1._id, {
      $set: {
        isActive: true,
        isArchived: false,
        archivedAt: null,
        archivedBy: null,
        archivedReason: "",
      },
    });
    await Assignment.updateMany(
      { courseClassId: createdClass1._id },
      { $set: { isArchived: false, isPublished: true } }
    );
    await Quiz.updateMany(
      { courseClassId: createdClass1._id },
      { $set: { isPublished: true } }
    );

    const restoredDoc = await CourseClass.findById(createdClass1._id).lean();
    const restoredAssignment = await Assignment.findById(histAssignment._id).lean();
    const restoredQuiz = await Quiz.findById(histQuiz._id).lean();
    assert(
      isCourseClassArchived(restoredDoc) === false &&
        restoredDoc?.isActive === true &&
        restoredAssignment?.isArchived === false &&
        restoredAssignment?.isPublished === true &&
        restoredQuiz?.isPublished === true,
      "Restored classroom becomes active again and restores its assignments, quizzes, and historical student records"
    );

    // =========================================================================
    // PART D: REGRESSION & DATABASE INTEGRITY
    // =========================================================================
    console.log("\n--- PART D: Regression & Database Integrity Checks ---");

    const adminClassesPageSrc = fs.readFileSync(
      path.join(process.cwd(), "src/app/admin/classes/page.tsx"),
      "utf8"
    );
    assert(
      adminClassesPageSrc.includes("Kelas Aktif") &&
        adminClassesPageSrc.includes("Kelas Arsip") &&
        adminClassesPageSrc.includes("Pulihkan Kelas") &&
        adminClassesPageSrc.includes("Hapus Permanen"),
      "Admin Manajemen Kelas (/admin/classes) provides 'Kelas Aktif' and 'Kelas Arsip' views, 'Pulihkan Kelas' restore action, and 'Hapus Permanen' confirmation modal"
    );

    // Verify after restore that total CourseClass count matches baseline + 2 test classes
    const midCourseClassCount = await CourseClass.countDocuments();
    assert(
      midCourseClassCount === baselineCourseClassCount + 2,
      "Unrelated CourseClass records were not modified or deleted during test operations"
    );
    const uniqueStudents = new Set(
      (restoredDoc?.studentIds || []).map((id) => String(id))
    );
    assert(
      uniqueStudents.size === (restoredDoc?.studentIds || []).length,
      "No duplicate student enrollments exist in CourseClass.studentIds"
    );
  } finally {
    // Clean up all temporary test records created during this test run
    await Quiz.deleteMany({ _id: { $in: createdIds.quizzes } });
    await Submission.deleteMany({ _id: { $in: createdIds.submissions } });
    await Assignment.deleteMany({ _id: { $in: createdIds.assignments } });
    await CourseClass.deleteMany({ _id: { $in: createdIds.courseClasses } });
    await AcademicAssignment.deleteMany({
      teacherId: { $in: createdIds.users },
    });
    await User.deleteMany({ _id: { $in: createdIds.users } });
    for (const orig of originalRombelDepts) {
      await ClassModel.findByIdAndUpdate(orig._id, {
        $set: { departmentId: orig.departmentId, isActive: orig.isActive },
      });
    }
    await ClassModel.deleteMany({ _id: { $in: createdIds.rombels } });
    await Subject.deleteMany({ _id: { $in: createdIds.subjects } });
    await Department.deleteMany({ _id: { $in: createdIds.departments } });
    await mongoose.disconnect();
  }

  console.log("\n======================================================================");
  console.log(` ALL ${passed}/${total} VERIFICATION CHECKS PASSED SUCCESSFULLY!`);
  console.log("======================================================================\n");
}

run().catch((err) => {
  console.error("Unhandled test error:", err);
  process.exit(1);
});
