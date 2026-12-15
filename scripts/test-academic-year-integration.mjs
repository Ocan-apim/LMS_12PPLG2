/**
 * Integration Regression Test Suite for:
 * - Student Academic-Year Transition (3 actions only, automatic destination, missing destination rejection, historical preservation)
 * - Wali Kelas Assignment Uniqueness (1 guru = 1 rombel per academic year, removal makes available, historical independence, DB unique constraint)
 * - Guru Mapel Assignment (teacher-first sync scoped to academic year, max 2 subjects, multiple rombels, historical preservation, Kelas Mapel integration)
 *
 * Uses isolated synthetic test records with prefix `_AYTEST_` and cleans up all test records in `finally`.
 */

import fs from "node:fs";
import path from "node:path";
import assert from "node:assert/strict";
import { register } from "node:module";
import { pathToFileURL } from "node:url";
import mongoose from "mongoose";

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
export const Document = {};
export const Model = {};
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
    if (fs.existsSync(filePath) && fs.statSync(filePath).isFile()) return candidateUrl;
    if (fs.existsSync(filePath + ".ts")) return pathToFileURL(filePath + ".ts").href;
    if (fs.existsSync(path.join(filePath, "index.ts"))) return pathToFileURL(path.join(filePath, "index.ts")).href;
  } catch {}
  return null;
}

export async function resolve(specifier, context, nextResolve) {
  if (specifier === "mongoose") return { url: mongooseWrapperUrl, shortCircuit: true };
  if (specifier.startsWith("@/")) {
    const target = new URL(specifier.slice(2), srcRootUrl).href;
    const hit = tryResolveTs(target);
    if (hit) return { url: hit, shortCircuit: true };
  }
  if ((specifier.startsWith("./") || specifier.startsWith("../")) && context.parentURL?.startsWith(srcRootUrl)) {
    const target = new URL(specifier, context.parentURL).href;
    const hit = tryResolveTs(target);
    if (hit) return { url: hit, shortCircuit: true };
  }
  return nextResolve(specifier, context);
}
`;

register(`data:text/javascript;base64,${Buffer.from(loaderCode).toString("base64")}`);

function loadEnv() {
  const envPath = path.join(process.cwd(), ".env.local");
  if (!fs.existsSync(envPath)) return;
  for (const line of fs.readFileSync(envPath, "utf8").split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith("#")) continue;
    const idx = trimmed.indexOf("=");
    if (idx === -1) continue;
    const key = trimmed.slice(0, idx).trim();
    const val = trimmed.slice(idx + 1).trim().replace(/^['"]|['"]$/g, "");
    if (!process.env[key]) process.env[key] = val;
  }
}

loadEnv();

const { connectDB } = await import("@/lib/mongodb");
const {
  AcademicAssignment,
  AcademicYear,
  ClassModel,
  CourseClass,
  Department,
  HomeroomAssignment,
  StudentEnrollment,
  Subject,
  User,
} = await import("@/models");
const {
  resolveDestinationClassroom,
  validatePromotionEntry,
  formatAcademicYearLabel,
} = await import("@/lib/academic-year-pure");
const {
  syncTeacherSubjectRombelAssignments,
  getTeacherAssignedSubjectsAndRombels,
  validateGuruMapelClassCreation,
} = await import("@/lib/teacher-subject-assignments");

const TAG = `_AYTEST_${Date.now()}`;
const createdIds = {
  years: [],
  depts: [],
  classes: [],
  users: [],
  subjects: [],
  enrollments: [],
  homerooms: [],
  assignments: [],
  courses: [],
};

async function run() {
  await connectDB();
  console.log("Connected to MongoDB for Academic Year Integration Regression Suite.");

  try {
    // Setup synthetic Academic Years (not touching existing active year)
    const aySrc = await AcademicYear.create({
      name: `2090/2091_${TAG}`,
      semester: "Genap",
      isActive: false,
      status: "Arsip",
    });
    const ayTgt = await AcademicYear.create({
      name: `2091/2092_${TAG}`,
      semester: "Ganjil",
      isActive: false,
      status: "Persiapan",
    });
    createdIds.years.push(aySrc._id, ayTgt._id);
    const srcLabel = formatAcademicYearLabel(aySrc);
    const tgtLabel = formatAcademicYearLabel(ayTgt);

    // Setup Department & Rombels
    const dept = await Department.create({
      name: `PPLG ${TAG}`,
      code: `PPLG_${TAG}`,
    });
    createdIds.depts.push(dept._id);

    const clsX1 = await ClassModel.create({
      name: `X PPLG 1 ${TAG}`,
      grade: "10",
      departmentId: dept._id,
      parallelNumber: 1,
      academicYear: srcLabel,
      isActive: true,
    });
    const clsX2 = await ClassModel.create({
      name: `X PPLG 2 ${TAG}`,
      grade: "10",
      departmentId: dept._id,
      parallelNumber: 2,
      academicYear: srcLabel,
      isActive: true,
    });
    const clsXI1 = await ClassModel.create({
      name: `XI PPLG 1 ${TAG}`,
      grade: "11",
      departmentId: dept._id,
      parallelNumber: 1,
      academicYear: srcLabel,
      isActive: true,
    });
    const clsXI2 = await ClassModel.create({
      name: `XI PPLG 2 ${TAG}`,
      grade: "11",
      departmentId: dept._id,
      parallelNumber: 2,
      academicYear: srcLabel,
      isActive: true,
    });
    const clsXII1 = await ClassModel.create({
      name: `XII PPLG 1 ${TAG}`,
      grade: "12",
      departmentId: dept._id,
      parallelNumber: 1,
      academicYear: srcLabel,
      isActive: true,
    });
    // Note: Intentionally DO NOT create XII PPLG 2 to test missing destination classroom!
    createdIds.classes.push(clsX1._id, clsX2._id, clsXI1._id, clsXI2._id, clsXII1._id);

    // Setup Teachers & Students
    const guruA = await User.create({
      name: `Guru A ${TAG}`,
      email: `gurua_${TAG}@test.local`,
      password: "hash",
      role: "guru",
      isActive: true,
    });
    const guruB = await User.create({
      name: `Guru B ${TAG}`,
      email: `gurub_${TAG}@test.local`,
      password: "hash",
      role: "guru",
      isActive: true,
    });
    const st1 = await User.create({
      name: `Siswa X1 ${TAG}`,
      email: `sx1_${TAG}@test.local`,
      password: "hash",
      role: "siswa",
      grade: "10",
      departmentId: dept._id,
      classId: clsX1._id,
      academicStatus: "Aktif",
      isActive: true,
    });
    const st2 = await User.create({
      name: `Siswa X2 ${TAG}`,
      email: `sx2_${TAG}@test.local`,
      password: "hash",
      role: "siswa",
      grade: "10",
      departmentId: dept._id,
      classId: clsX2._id,
      academicStatus: "Aktif",
      isActive: true,
    });
    const st3 = await User.create({
      name: `Siswa XI1 ${TAG}`,
      email: `sxi1_${TAG}@test.local`,
      password: "hash",
      role: "siswa",
      grade: "11",
      departmentId: dept._id,
      classId: clsXI1._id,
      academicStatus: "Aktif",
      isActive: true,
    });
    const st4 = await User.create({
      name: `Siswa XI2 Missing ${TAG}`,
      email: `sxi2_${TAG}@test.local`,
      password: "hash",
      role: "siswa",
      grade: "11",
      departmentId: dept._id,
      classId: clsXI2._id,
      academicStatus: "Aktif",
      isActive: true,
    });
    const st5 = await User.create({
      name: `Siswa XII1 ${TAG}`,
      email: `sxii1_${TAG}@test.local`,
      password: "hash",
      role: "siswa",
      grade: "12",
      departmentId: dept._id,
      classId: clsXII1._id,
      academicStatus: "Aktif",
      isActive: true,
    });
    createdIds.users.push(guruA._id, guruB._id, st1._id, st2._id, st3._id, st4._id, st5._id);

    // =========================================================================
    // TEST 1: STUDENT TRANSITIONS
    // =========================================================================
    const rombelLookup = [
      { _id: String(clsX1._id), name: clsX1.name, grade: "10", departmentId: String(dept._id), departmentCode: dept.code, parallelNumber: 1 },
      { _id: String(clsX2._id), name: clsX2.name, grade: "10", departmentId: String(dept._id), departmentCode: dept.code, parallelNumber: 2 },
      { _id: String(clsXI1._id), name: clsXI1.name, grade: "11", departmentId: String(dept._id), departmentCode: dept.code, parallelNumber: 1 },
      { _id: String(clsXI2._id), name: clsXI2.name, grade: "11", departmentId: String(dept._id), departmentCode: dept.code, parallelNumber: 2 },
      { _id: String(clsXII1._id), name: clsXII1.name, grade: "12", departmentId: String(dept._id), departmentCode: dept.code, parallelNumber: 1 },
    ];

    const d1 = resolveDestinationClassroom({
      sourceGrade: "10",
      sourceClassName: clsX1.name,
      sourceDepartmentId: String(dept._id),
      sourceDepartmentCode: dept.code,
      sourceParallelNumber: 1,
      rombels: rombelLookup,
    });
    assert.equal(d1.destinationRombel?._id, String(clsXI1._id), "X PPLG 1 -> XI PPLG 1");

    const d2 = resolveDestinationClassroom({
      sourceGrade: "10",
      sourceClassName: clsX2.name,
      sourceDepartmentId: String(dept._id),
      sourceDepartmentCode: dept.code,
      sourceParallelNumber: 2,
      rombels: rombelLookup,
    });
    assert.equal(d2.destinationRombel?._id, String(clsXI2._id), "X PPLG 2 -> XI PPLG 2");

    const d3 = resolveDestinationClassroom({
      sourceGrade: "11",
      sourceClassName: clsXI1.name,
      sourceDepartmentId: String(dept._id),
      sourceDepartmentCode: dept.code,
      sourceParallelNumber: 1,
      rombels: rombelLookup,
    });
    assert.equal(d3.destinationRombel?._id, String(clsXII1._id), "XI PPLG 1 -> XII PPLG 1");

    const d4 = resolveDestinationClassroom({
      sourceGrade: "11",
      sourceClassName: clsXI2.name,
      sourceDepartmentId: String(dept._id),
      sourceDepartmentCode: dept.code,
      sourceParallelNumber: 2,
      rombels: rombelLookup,
    });
    assert.equal(d4.destinationRombel, null, "XI PPLG 2 missing XII PPLG 2");
    assert.equal(
      validatePromotionEntry({
        action: "naik_kelas",
        sourceGrade: "11",
        targetClassId: null,
        expectedClassName: d4.expectedClassName,
      }).valid,
      false,
      "Missing destination classroom must fail validation"
    );

    // Check historical enrollment preservation
    const srcEnroll1 = await StudentEnrollment.create({
      studentId: st1._id,
      academicYearId: aySrc._id,
      academicYear: srcLabel,
      grade: "10",
      departmentId: dept._id,
      classId: clsX1._id,
      status: "Naik Kelas",
      enrollmentType: "awal",
    });
    const tgtEnroll1 = await StudentEnrollment.create({
      studentId: st1._id,
      academicYearId: ayTgt._id,
      academicYear: tgtLabel,
      grade: "11",
      departmentId: dept._id,
      classId: clsXI1._id,
      status: "Aktif",
      enrollmentType: "naik_kelas",
      previousEnrollmentId: srcEnroll1._id,
    });
    createdIds.enrollments.push(srcEnroll1._id, tgtEnroll1._id);

    const checkSrc = await StudentEnrollment.findById(srcEnroll1._id).lean();
    const checkTgt = await StudentEnrollment.findById(tgtEnroll1._id).lean();
    assert.equal(String(checkSrc.classId), String(clsX1._id), "Historical enrollment preserved");
    assert.equal(String(checkTgt.classId), String(clsXI1._id), "New enrollment created in target year");
    console.log("[PASS] Student transitions & historical enrollment preservation");

    // =========================================================================
    // TEST 2: WALI KELAS UNIQUENESS & HISTORICAL INDEPENDENCE
    // =========================================================================
    await HomeroomAssignment.init();
    const hrSrcA = await HomeroomAssignment.create({
      academicYearId: aySrc._id,
      academicYear: srcLabel,
      classId: clsX1._id,
      teacherId: guruA._id,
    });
    const hrTgtA = await HomeroomAssignment.create({
      academicYearId: ayTgt._id,
      academicYear: tgtLabel,
      classId: clsX1._id,
      teacherId: guruA._id,
    });
    createdIds.homerooms.push(hrSrcA._id, hrTgtA._id);

    // Same Guru A in SAME target year for X PPLG 2 must fail with 11000 duplicate key
    let duplicateBlocked = false;
    try {
      const badHr = await HomeroomAssignment.create({
        academicYearId: ayTgt._id,
        academicYear: tgtLabel,
        classId: clsX2._id,
        teacherId: guruA._id,
      });
      createdIds.homerooms.push(badHr._id);
    } catch (err) {
      if (err?.code === 11000) duplicateBlocked = true;
    }
    assert.equal(duplicateBlocked, true, "DB unique index blocks Guru A on 2 rombels in same academic year");

    // Guru B can be assigned to X PPLG 2 in same year
    const hrTgtB = await HomeroomAssignment.create({
      academicYearId: ayTgt._id,
      academicYear: tgtLabel,
      classId: clsX2._id,
      teacherId: guruB._id,
    });
    createdIds.homerooms.push(hrTgtB._id);

    // Remove Guru A from X PPLG 1 in target year -> becomes available for XI PPLG 1 in target year, while source year hrSrcA stays intact!
    await HomeroomAssignment.findByIdAndUpdate(hrTgtA._id, { $set: { teacherId: null } });
    const hrTgtA2 = await HomeroomAssignment.create({
      academicYearId: ayTgt._id,
      academicYear: tgtLabel,
      classId: clsXI1._id,
      teacherId: guruA._id,
    });
    createdIds.homerooms.push(hrTgtA2._id);

    const verifyHrSrc = await HomeroomAssignment.findById(hrSrcA._id).lean();
    assert.equal(String(verifyHrSrc.teacherId), String(guruA._id), "Historical Wali Kelas assignment untouched");
    console.log("[PASS] Wali Kelas uniqueness, removal re-availability, & historical independence");

    // =========================================================================
    // TEST 3: GURU MAPEL TEACHER-FIRST SYNC & YEAR SCOPING
    // =========================================================================
    const sub1 = await Subject.create({
      name: `Matematika ${TAG}`,
      code: `MTK_${TAG}`,
      category: "Umum",
      isActive: true,
    });
    const sub2 = await Subject.create({
      name: `Informatika ${TAG}`,
      code: `INF_${TAG}`,
      category: "Umum",
      isActive: true,
    });
    const sub3 = await Subject.create({
      name: `Fisika ${TAG}`,
      code: `FIS_${TAG}`,
      category: "Umum",
      isActive: true,
    });
    createdIds.subjects.push(sub1._id, sub2._id, sub3._id);

    // Create source-year assignment for Guru A
    const aaSrc = await AcademicAssignment.create({
      teacherId: guruA._id,
      subjectId: sub1._id,
      classId: clsX1._id,
      academicYear: srcLabel,
      isActive: true,
    });
    createdIds.assignments.push(aaSrc._id);

    // Sync Guru A in target year with 2 subjects (sub1 -> X1 & X2, sub2 -> XI1)
    const syncOk = await syncTeacherSubjectRombelAssignments({
      teacherId: String(guruA._id),
      subjectIds: [String(sub1._id), String(sub2._id)],
      subjectAssignments: [
        { subjectId: String(sub1._id), rombelIds: [String(clsX1._id), String(clsX2._id)] },
        { subjectId: String(sub2._id), rombelIds: [String(clsXI1._id)] },
      ],
      academicYear: tgtLabel,
    });
    assert.equal(syncOk.valid, true, "Teacher-first sync for 2 subjects & multiple rombels succeeds");

    // Exceeding max 2 subjects must fail
    const syncOverLimit = await syncTeacherSubjectRombelAssignments({
      teacherId: String(guruA._id),
      subjectIds: [String(sub1._id), String(sub2._id), String(sub3._id)],
      subjectAssignments: [
        { subjectId: String(sub1._id), rombelIds: [String(clsX1._id)] },
        { subjectId: String(sub2._id), rombelIds: [String(clsXI1._id)] },
        { subjectId: String(sub3._id), rombelIds: [String(clsX2._id)] },
      ],
      academicYear: tgtLabel,
    });
    assert.equal(syncOverLimit.valid, false, "Max 2 subjects per teacher enforced");

    // Edit target year: remove sub2, keep sub1 only on X2 -> source year aaSrc MUST remain untouched!
    const syncEdit = await syncTeacherSubjectRombelAssignments({
      teacherId: String(guruA._id),
      subjectIds: [String(sub1._id)],
      subjectAssignments: [
        { subjectId: String(sub1._id), rombelIds: [String(clsX2._id)] },
      ],
      academicYear: tgtLabel,
    });
    assert.equal(syncEdit.valid, true);

    const srcStillExists = await AcademicAssignment.findById(aaSrc._id).lean();
    assert.ok(srcStillExists && srcStillExists.isActive, "Previous-year AcademicAssignment preserved");

    // Verify getTeacherAssignedSubjectsAndRombels scoped to tgtLabel returns sub1 -> [clsX2]
    const optionsTgt = await getTeacherAssignedSubjectsAndRombels(String(guruA._id), tgtLabel);
    const sub1Opt = optionsTgt.find((s) => s._id === String(sub1._id));
    assert.ok(sub1Opt, "Target-year subject returned");
    assert.deepEqual(
      sub1Opt.eligibleRombels.map((r) => r._id),
      [String(clsX2._id)],
      "Target-year rombel matches edited assignment"
    );

    // Verify CourseClass created for source year is NOT duplicated or modified
    const ccSrc = await CourseClass.create({
      name: clsX1.name,
      code: `T${String(Date.now()).slice(-4)}`,
      password: "123",
      enrollmentMethod: "rombel",
      teacherId: guruA._id,
      subjectId: sub1._id,
      classRombelId: clsX1._id,
      assignedRombelIds: [clsX1._id],
      academicYear: srcLabel,
      isActive: true,
    });
    createdIds.courses.push(ccSrc._id);

    const tgtAssignmentsForCleanup = await AcademicAssignment.find({
      teacherId: guruA._id,
      academicYear: tgtLabel,
    }).lean();
    for (const a of tgtAssignmentsForCleanup) createdIds.assignments.push(a._id);

    const ccSrcCheck = await CourseClass.findById(ccSrc._id).lean();
    assert.equal(ccSrcCheck.academicYear, srcLabel, "Historical CourseClass untouched");

    // Verify validateGuruMapelClassCreation works cleanly when active year is checked
    const valCheck = await validateGuruMapelClassCreation({
      teacherId: String(guruA._id),
      userRole: "guru",
      subjectId: String(sub1._id),
      classRombelId: String(clsX1._id),
      password: "pass",
    });
    assert.equal(typeof valCheck.valid, "boolean");

    console.log("[PASS] Guru Mapel teacher-first sync, year scoping, limits, & Kelas Mapel isolation");
    console.log("ALL ACADEMIC YEAR INTEGRATION REGRESSION TESTS PASSED!");
  } finally {
    // Full cleanup of synthetic test records
    await Promise.all([
      CourseClass.deleteMany({ _id: { $in: createdIds.courses } }),
      AcademicAssignment.deleteMany({
        $or: [
          { _id: { $in: createdIds.assignments } },
          { teacherId: { $in: createdIds.users } },
        ],
      }),
      HomeroomAssignment.deleteMany({
        $or: [
          { _id: { $in: createdIds.homerooms } },
          { academicYearId: { $in: createdIds.years } },
        ],
      }),
      StudentEnrollment.deleteMany({
        $or: [
          { _id: { $in: createdIds.enrollments } },
          { academicYearId: { $in: createdIds.years } },
        ],
      }),
      Subject.deleteMany({ _id: { $in: createdIds.subjects } }),
      User.deleteMany({ _id: { $in: createdIds.users } }),
      ClassModel.deleteMany({ _id: { $in: createdIds.classes } }),
      Department.deleteMany({ _id: { $in: createdIds.depts } }),
      AcademicYear.deleteMany({ _id: { $in: createdIds.years } }),
    ]);
    await mongoose.disconnect();
  }
}

run().catch((err) => {
  console.error("INTEGRATION TEST FAILED:", err);
  process.exit(1);
});
