/**
 * Automated Verification Suite for Learnix LMS — Wali Kelas Workspace
 *
 * Tests (non-destructive, zero DB mutation):
 * 1. Navigation structure (`WALI_KELAS_NAV` — 5 items, no Rapor nav)
 * 2. Ranking methodology (`computeStandardCompetitionRanking` — 1, 1, 3 ties, incomplete exclusion, no fabrication)
 * 3. Nilai Kelas view builder (`buildWaliKelasClassGradesView` — subject selection, 0 vs missing distinction, foreign subject rejection)
 * 4. Backend rombel param guard (`rejectForeignRombelParam` — 403 on mismatched classId/rombelId)
 * 5. Excel export schema & leading-zero / Indonesian text preservation via `xlsx`
 *
 * Run:
 *   node --experimental-strip-types scripts/test-wali-kelas.mjs
 */

import * as XLSX from "xlsx";
import { WALI_KELAS_NAV } from "../src/lib/navigation.ts";
import {
  buildSafeExportFilename,
  buildStudentExportWorkbook,
  buildWaliKelasClassGradesView,
  computeStandardCompetitionRanking,
  isForeignRombelRequested,
  WALI_KELAS_STUDENT_EXPORT_HEADERS,
} from "../src/lib/wali-kelas-pure.ts";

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

console.log("\n=== 1. Navigation Structure ===");
assert(WALI_KELAS_NAV.length === 5, "WALI_KELAS_NAV has exactly 5 items");
assert(
  WALI_KELAS_NAV.map((i) => i.label).join(" | ") ===
    "Dashboard Wali Kelas | Data Siswa | Nilai Akademik | Nilai Kelas | Peringkat Siswa",
  "WALI_KELAS_NAV labels match exact specification and order"
);
assert(
  !WALI_KELAS_NAV.some((i) => /rapor/i.test(i.label) || /rapor/i.test(i.href)),
  "WALI_KELAS_NAV contains no Rapor navigation"
);

console.log("\n=== 2. Ranking Calculation & Readiness ===");
const unreadyRankings = computeStandardCompetitionRanking(
  [
    {
      studentId: "s1",
      studentName: "Andi",
      nis: "001",
      nisn: "0001",
      officialFinalAverage: null,
      officialSubjectsCompleted: 0,
      totalSubjects: 3,
      assessmentAverageReference: 88,
      gradedAssessmentSubjects: 3,
      missingSubjects: ["Matematika", "Basis Data", "Bahasa Indonesia"],
    },
  ],
  false
);
assert(
  unreadyRankings.length === 1 &&
    unreadyRankings[0].rank === null &&
    unreadyRankings[0].readinessStatus === "unavailable",
  "No ranks fabricated when officialFinalGradesSupported is false"
);

const tiedRankings = computeStandardCompetitionRanking(
  [
    {
      studentId: "s1",
      studentName: "Budi",
      nis: "001",
      nisn: "0001",
      officialFinalAverage: 90,
      officialSubjectsCompleted: 3,
      totalSubjects: 3,
      assessmentAverageReference: 90,
      gradedAssessmentSubjects: 3,
      missingSubjects: [],
    },
    {
      studentId: "s2",
      studentName: "Andi",
      nis: "002",
      nisn: "0002",
      officialFinalAverage: 90,
      officialSubjectsCompleted: 3,
      totalSubjects: 3,
      assessmentAverageReference: 90,
      gradedAssessmentSubjects: 3,
      missingSubjects: [],
    },
    {
      studentId: "s3",
      studentName: "Citra",
      nis: "003",
      nisn: "0003",
      officialFinalAverage: 82,
      officialSubjectsCompleted: 3,
      totalSubjects: 3,
      assessmentAverageReference: 82,
      gradedAssessmentSubjects: 3,
      missingSubjects: [],
    },
    {
      studentId: "s4",
      studentName: "Dewi",
      nis: "004",
      nisn: "0004",
      officialFinalAverage: null,
      officialSubjectsCompleted: 2,
      totalSubjects: 3,
      assessmentAverageReference: 85,
      gradedAssessmentSubjects: 2,
      missingSubjects: ["Basis Data"],
    },
  ],
  true
);

assert(
  tiedRankings[0].studentName === "Andi" &&
    tiedRankings[0].rank === 1 &&
    tiedRankings[0].isTied === true,
  "Tie #1 gets rank 1 and isTied=true (sorted alphabetically)"
);
assert(
  tiedRankings[1].studentName === "Budi" &&
    tiedRankings[1].rank === 1 &&
    tiedRankings[1].isTied === true,
  "Tie #2 gets rank 1 and isTied=true"
);
assert(
  tiedRankings[2].studentName === "Citra" &&
    tiedRankings[2].rank === 3 &&
    tiedRankings[2].isTied === false,
  "Standard competition ranking skips to rank 3 after two rank-1 ties"
);
assert(
  tiedRankings[3].studentName === "Dewi" &&
    tiedRankings[3].rank === null &&
    tiedRankings[3].readinessStatus === "incomplete",
  "Incomplete student is excluded from rank (null, not 0)"
);

console.log("\n=== 3. Nilai Kelas View Builder (0 vs Missing & Subject Auth) ===");
const sampleDataset = {
  homeroomClass: {
    id: "65f000000000000000000001",
    name: "XI PPLG 2",
    grade: "11",
    academicYear: "2024/2025 - Genap",
    studentCount: 3,
  },
  appliedFilters: {
    academicYear: "2024/2025",
    semester: "Genap",
    subjectId: null,
    studentId: null,
  },
  availableAcademicYears: ["2024/2025"],
  availableSemesters: ["Ganjil", "Genap"],
  availablePeriods: [],
  activePeriod: null,
  subjects: [
    {
      subjectId: "subj-mtk",
      subjectName: "Matematika",
      subjectCode: "MTK",
      teacherName: "Budi Pratama",
      academicYear: "2024/2025 - Genap",
      assignmentAverage: 50,
      quizAverage: 40,
      assessmentAverage: 45,
      gradedStudentCount: 2,
      totalStudentCount: 3,
      totalAssignmentCount: 1,
      totalQuizCount: 1,
      hasOfficialFinalGrades: false,
    },
    {
      subjectId: "subj-bd",
      subjectName: "Basis Data",
      subjectCode: "BD",
      teacherName: "Budi Santoso",
      academicYear: "2024/2025 - Genap",
      assignmentAverage: 88,
      quizAverage: null,
      assessmentAverage: 88,
      gradedStudentCount: 1,
      totalStudentCount: 3,
      totalAssignmentCount: 1,
      totalQuizCount: 0,
      hasOfficialFinalGrades: false,
    },
  ],
  students: [
    {
      studentId: "st-1",
      name: "Ahmad",
      nis: "001234567",
      nisn: "0098765432",
      gender: "Laki-laki",
      birthPlace: "Yogyakarta",
      birthDate: "2009-06-29T00:00:00.000Z",
      address: "Jl. Malioboro No. 1",
      email: "ahmad@siswa.sch.id",
      phone: null,
      avatar: null,
      overallAverage: 90,
      assignmentAverage: 90,
      quizAverage: 80,
      gradedSubjectCount: 2,
      totalSubjectCount: 2,
      gradedAssessmentCount: 3,
      totalAssessmentCount: 3,
      pendingAssessmentCount: 0,
      completenessStatus: "lengkap",
      subjects: [
        {
          subjectId: "subj-mtk",
          subjectName: "Matematika",
          subjectCode: "MTK",
          teacherName: "Budi Pratama",
          academicYear: "2024/2025 - Genap",
          courseClassIds: ["cc-1"],
          assignmentAverage: 100,
          quizAverage: 80,
          assessmentAverage: 90,
          officialFinalGrade: null,
          gradedAssignmentCount: 1,
          totalAssignmentCount: 1,
          gradedQuizCount: 1,
          totalQuizCount: 1,
          completedAssessmentCount: 2,
          academicProgress: 100,
          pendingCount: 0,
          status: "complete",
          assignments: [],
          quizzes: [],
        },
        {
          subjectId: "subj-bd",
          subjectName: "Basis Data",
          subjectCode: "BD",
          teacherName: "Budi Santoso",
          academicYear: "2024/2025 - Genap",
          courseClassIds: ["cc-2"],
          assignmentAverage: 88,
          quizAverage: null,
          assessmentAverage: 88,
          officialFinalGrade: null,
          gradedAssignmentCount: 1,
          totalAssignmentCount: 1,
          gradedQuizCount: 0,
          totalQuizCount: 0,
          completedAssessmentCount: 1,
          academicProgress: 100,
          pendingCount: 0,
          status: "complete",
          assignments: [],
          quizzes: [],
        },
      ],
    },
    {
      studentId: "st-2",
      name: "Beni (Nilai Nol)",
      nis: "001234568",
      nisn: "0098765433",
      gender: "Laki-laki",
      birthPlace: "Bandung",
      birthDate: null,
      address: null,
      email: null,
      phone: null,
      avatar: null,
      overallAverage: 0,
      assignmentAverage: 0,
      quizAverage: 0,
      gradedSubjectCount: 1,
      totalSubjectCount: 2,
      gradedAssessmentCount: 2,
      totalAssessmentCount: 3,
      pendingAssessmentCount: 0,
      completenessStatus: "sebagian",
      subjects: [
        {
          subjectId: "subj-mtk",
          subjectName: "Matematika",
          subjectCode: "MTK",
          teacherName: "Budi Pratama",
          academicYear: "2024/2025 - Genap",
          courseClassIds: ["cc-1"],
          assignmentAverage: 0,
          quizAverage: 0,
          assessmentAverage: 0,
          officialFinalGrade: null,
          gradedAssignmentCount: 1,
          totalAssignmentCount: 1,
          gradedQuizCount: 1,
          totalQuizCount: 1,
          completedAssessmentCount: 2,
          academicProgress: 100,
          pendingCount: 0,
          status: "complete",
          assignments: [],
          quizzes: [],
        },
        {
          subjectId: "subj-bd",
          subjectName: "Basis Data",
          subjectCode: "BD",
          teacherName: "Budi Santoso",
          academicYear: "2024/2025 - Genap",
          courseClassIds: ["cc-2"],
          assignmentAverage: null,
          quizAverage: null,
          assessmentAverage: null,
          officialFinalGrade: null,
          gradedAssignmentCount: 0,
          totalAssignmentCount: 1,
          gradedQuizCount: 0,
          totalQuizCount: 0,
          completedAssessmentCount: 0,
          academicProgress: 0,
          pendingCount: 0,
          status: "no_grades",
          assignments: [],
          quizzes: [],
        },
      ],
    },
    {
      studentId: "st-3",
      name: "Citra (Belum Dinilai)",
      nis: "001234569",
      nisn: "0098765434",
      gender: "Perempuan",
      birthPlace: "Surabaya",
      birthDate: null,
      address: null,
      email: null,
      phone: null,
      avatar: null,
      overallAverage: null,
      assignmentAverage: null,
      quizAverage: null,
      gradedSubjectCount: 0,
      totalSubjectCount: 2,
      gradedAssessmentCount: 0,
      totalAssessmentCount: 3,
      pendingAssessmentCount: 0,
      completenessStatus: "belum_ada_nilai",
      subjects: [
        {
          subjectId: "subj-mtk",
          subjectName: "Matematika",
          subjectCode: "MTK",
          teacherName: "Budi Pratama",
          academicYear: "2024/2025 - Genap",
          courseClassIds: ["cc-1"],
          assignmentAverage: null,
          quizAverage: null,
          assessmentAverage: null,
          officialFinalGrade: null,
          gradedAssignmentCount: 0,
          totalAssignmentCount: 1,
          gradedQuizCount: 0,
          totalQuizCount: 1,
          completedAssessmentCount: 0,
          academicProgress: 0,
          pendingCount: 0,
          status: "no_grades",
          assignments: [],
          quizzes: [],
        },
        {
          subjectId: "subj-bd",
          subjectName: "Basis Data",
          subjectCode: "BD",
          teacherName: "Budi Santoso",
          academicYear: "2024/2025 - Genap",
          courseClassIds: ["cc-2"],
          assignmentAverage: null,
          quizAverage: null,
          assessmentAverage: null,
          officialFinalGrade: null,
          gradedAssignmentCount: 0,
          totalAssignmentCount: 1,
          gradedQuizCount: 0,
          totalQuizCount: 0,
          completedAssessmentCount: 0,
          academicProgress: 0,
          pendingCount: 0,
          status: "no_grades",
          assignments: [],
          quizzes: [],
        },
      ],
    },
  ],
  dashboard: {
    totalStudents: 3,
    studentsWithGrades: 2,
    studentsWithoutGrades: 1,
    totalSubjects: 2,
    classAverage: 45,
    highestResult: { studentId: "st-1", studentName: "Ahmad", score: 90 },
    lowestResult: { studentId: "st-2", studentName: "Beni (Nilai Nol)", score: 0 },
    distribution: [],
    subjectSummaries: [],
    performanceNote: "",
  },
  rankings: {
    officialFinalGradesSupported: false,
    readinessStatus: "unavailable",
    readinessReason: "",
    tieConvention: "",
    totalStudents: 3,
    rankedStudentCount: 0,
    incompleteStudentCount: 3,
    totalSubjects: 2,
    entries: [],
  },
  gradingPolicy: {
    officialFinalGradesSupported: false,
    sourceDescription: "",
    calculationNote: "",
  },
};

const defaultView = buildWaliKelasClassGradesView(sampleDataset);
assert(
  !defaultView.unauthorizedSubject &&
    defaultView.data?.selectedSubject?.subjectId === "subj-mtk",
  "Default Nilai Kelas view selects first subject of assigned rombel"
);
assert(
  defaultView.data?.summary.distribution.A === 1 &&
    defaultView.data?.summary.distribution.D === 1 &&
    defaultView.data?.summary.distribution.incomplete === 1,
  "Distinguishes score 0 (bucket D) from missing grade null (incomplete)"
);
assert(
  defaultView.data?.students[1].average === 0 &&
    defaultView.data?.students[2].average === null,
  "Preserves 0 score separately from null missing score"
);

const bdView = buildWaliKelasClassGradesView(sampleDataset, "subj-bd");
assert(
  !bdView.unauthorizedSubject &&
    bdView.data?.selectedSubject?.subjectId === "subj-bd" &&
    bdView.data?.summary.average === 88,
  "Selecting another subject in rombel returns that subject's grades and average"
);

const foreignView = buildWaliKelasClassGradesView(
  sampleDataset,
  "subj-other-rombel"
);
assert(
  foreignView.unauthorizedSubject === true && foreignView.data === null,
  "Rejects subjectId that does not belong to the assigned rombel"
);

console.log("\n=== 4. Backend Foreign Rombel Param Guard ===");
const homeroom = sampleDataset.homeroomClass;
assert(
  !isForeignRombelRequested(
    "http://localhost/api/wali-kelas/students",
    homeroom.id
  ),
  "Allows request with no classId/rombelId param"
);
assert(
  !isForeignRombelRequested(
    `http://localhost/api/wali-kelas/students?classId=${homeroom.id}`,
    homeroom.id
  ),
  "Allows request matching own homeroomClass.id"
);
assert(
  isForeignRombelRequested(
    "http://localhost/api/wali-kelas/students?classId=65f000000000000000000999",
    homeroom.id
  ),
  "Flags foreign classId param for HTTP 403 rejection"
);
assert(
  isForeignRombelRequested(
    "http://localhost/api/wali-kelas/students/export?rombelId=other",
    homeroom.id
  ),
  "Flags foreign rombelId param for HTTP 403 rejection"
);

console.log("\n=== 5. Excel Workbook Verification (Production Builder) ===");
const buf = buildStudentExportWorkbook([
  {
    name: "Ahmad Bagus Pratama",
    gender: "Laki-laki",
    birthPlace: "Yogyakarta",
    birthDate: "2009-06-29T00:00:00.000Z",
    address: "Jl. Malioboro No. 1, Daerah Istimewa Yogyakarta",
    nisn: "0098765432",
    nis: "001234567",
  },
  {
    name: "Siti Rahmawati",
    gender: "Perempuan",
    birthPlace: null,
    birthDate: null,
    address: null,
    nisn: null,
    nis: null,
  },
]);
const parsedWb = XLSX.read(buf, { type: "buffer" });
const parsedSheet = parsedWb.Sheets["Data Siswa"];
const parsedRows = XLSX.utils.sheet_to_json(parsedSheet, { header: 1, raw: false });
assert(
  JSON.stringify(parsedRows[0]) ===
    JSON.stringify([...WALI_KELAS_STUDENT_EXPORT_HEADERS]),
  "Excel headers match the exact 7 required Indonesian columns"
);
assert(
  parsedRows[1][0] === "Ahmad Bagus Pratama" &&
    parsedRows[1][3] === "29/06/2009" &&
    parsedRows[1][4] === "Jl. Malioboro No. 1, Daerah Istimewa Yogyakarta" &&
    parsedRows[1][5] === "0098765432" &&
    parsedRows[1][6] === "001234567",
  "Excel preserves Indonesian text, DD/MM/YYYY date formatting, and leading zeros on NISN/NIS"
);
assert(
  parsedRows[2][2] === "-" &&
    parsedRows[2][3] === "-" &&
    parsedRows[2][4] === "-" &&
    parsedRows[2][5] === "-" &&
    parsedRows[2][6] === "-",
  "Excel handles missing student fields gracefully with '-'"
);
assert(
  buildSafeExportFilename("XI PPLG 2") === "Data_Siswa_XI_PPLG_2.xlsx",
  "Filename sanitizes rombel name to Data_Siswa_XI_PPLG_2.xlsx"
);

console.log(`\nALL PASSED: ${passed}/${total} assertions succeeded.\n`);
