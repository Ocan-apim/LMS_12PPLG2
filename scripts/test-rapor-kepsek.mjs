import assert from "node:assert/strict";
import * as XLSX from "xlsx";
import {
  calculateRaporStudentGrade,
  categorizeRaporActivity,
  sortActivitiesChronologically,
  validateRaporWeights,
} from "../src/lib/rapor-pure.ts";
import {
  buildRaporExcelWorkbook,
  parseRaporExcelWorkbook,
  RAPOR_DATA_SHEET_NAME,
  RAPOR_META_SHEET_NAME,
} from "../src/lib/rapor-excel.ts";
import {
  computeSubjectAveragesFromGrades,
  computeTopRombelRankings,
} from "../src/lib/kepsek-analytics.ts";

// 1. Grading weights validation
{
  const ok = validateRaporWeights({ tugasWeight: 40, kuisWeight: 20, ujianWeight: 40 });
  assert.equal(ok.valid, true);
  assert.deepEqual(ok.weights, { tugasWeight: 40, kuisWeight: 20, ujianWeight: 40 });

  const badSum = validateRaporWeights({ tugasWeight: 50, kuisWeight: 20, ujianWeight: 40 });
  assert.equal(badSum.valid, false);

  const neg = validateRaporWeights({ tugasWeight: -10, kuisWeight: 60, ujianWeight: 50 });
  assert.equal(neg.valid, false);
}

// 2. Chronological ordering (oldest -> newest, deterministic tie-breaker)
{
  const sorted = sortActivitiesChronologically([
    { _id: "b", title: "Tugas Z", createdAt: "2026-01-10T08:00:00Z" },
    { _id: "c", title: "Tugas A", createdAt: "2026-01-05T08:00:00Z" },
    { _id: "a", title: "Tugas M", createdAt: "2026-01-10T08:00:00Z" },
  ]);
  assert.deepEqual(
    sorted.map((x) => x._id),
    ["c", "a", "b"]
  );
}

// 3. Activity categorization
{
  assert.equal(categorizeRaporActivity({ sourceType: "assignment", assignmentType: "tugas", title: "Tugas 1" }), "tugas");
  assert.equal(categorizeRaporActivity({ sourceType: "quiz", title: "Kuis Dasar" }), "kuis");
  assert.equal(categorizeRaporActivity({ sourceType: "quiz", title: "Ujian Tengah Semester" }), "ujian");
}

// 4. Final grade calculation & missing-component policy
{
  const complete = calculateRaporStudentGrade({
    activities: [
      { category: "tugas", score: 80 },
      { category: "tugas", score: 90 },
      { category: "kuis", score: 100 },
      { category: "ujian", score: 85 },
    ],
    weights: { tugasWeight: 40, kuisWeight: 20, ujianWeight: 40 },
  });
  assert.equal(complete.complete, true);
  assert.equal(complete.tugasAverage, 85);
  assert.equal(complete.kuisAverage, 100);
  assert.equal(complete.ujianAverage, 85);
  assert.equal(complete.finalGrade, 88); // 85*0.4 + 100*0.2 + 85*0.4 = 34 + 20 + 34 = 88

  const missingCell = calculateRaporStudentGrade({
    activities: [
      { category: "tugas", score: 80 },
      { category: "tugas", score: null },
      { category: "kuis", score: 100 },
      { category: "ujian", score: 85 },
    ],
    weights: { tugasWeight: 40, kuisWeight: 20, ujianWeight: 40 },
  });
  assert.equal(missingCell.complete, false);
  assert.equal(missingCell.finalGrade, null);
  assert.deepEqual(missingCell.missingComponents, ["Tugas"]);
}

// 5. Excel export + duplicate activity names + hidden metadata + roundtrip parse
{
  const scores = new Map();
  scores.set(
    "st1",
    new Map([
      ["act_1", 85],
      ["act_2", 90],
      ["act_3", 80],
      ["act_4", 88],
      ["act_5", 82],
    ])
  );
  scores.set(
    "st2",
    new Map([
      ["act_1", 78],
      ["act_2", null], // missing -> should export as ""
      ["act_3", 85],
      ["act_4", 80],
      ["act_5", 90],
    ])
  );

  const { workbook, buffer } = buildRaporExcelWorkbook({
    metadata: {
      courseClassId: "cc1",
      rombelId: "rombel1",
      subjectId: "subj1",
      teacherId: "teacher1",
      academicYear: "2025/2026",
      semester: "Genap",
      activities: [
        { colIndex: 2, activityId: "act_1", sourceType: "assignment", category: "tugas", title: "Tugas Gim Unity", createdAt: "2026-01-01T00:00:00Z" },
        { colIndex: 3, activityId: "act_2", sourceType: "assignment", category: "tugas", title: "Tugas Gim Roblox", createdAt: "2026-01-02T00:00:00Z" },
        { colIndex: 4, activityId: "act_3", sourceType: "assignment", category: "tugas", title: "Tugas Gim Unity", createdAt: "2026-01-03T00:00:00Z" },
        { colIndex: 5, activityId: "act_4", sourceType: "quiz", category: "kuis", title: "Kuis Dasar", createdAt: "2026-01-04T00:00:00Z" },
        { colIndex: 6, activityId: "act_5", sourceType: "quiz", category: "ujian", title: "Ujian Tengah Semester", createdAt: "2026-01-05T00:00:00Z" },
      ],
      students: [
        { rowIndex: 1, studentId: "st1", nis: "1001", nisn: "001", name: "Andi" },
        { rowIndex: 2, studentId: "st2", nis: "1002", nisn: "002", name: "Budi" },
      ],
    },
    studentScores: scores,
    weights: { tugasWeight: 40, kuisWeight: 20, ujianWeight: 40 },
  });

  // Check visible sheet headers preserve duplicate titles exactly
  const visibleRows = XLSX.utils.sheet_to_json(workbook.Sheets[RAPOR_DATA_SHEET_NAME], { header: 1, defval: "" });
  assert.deepEqual(visibleRows[0], [
    "No.",
    "Nama",
    "Tugas Gim Unity",
    "Tugas Gim Roblox",
    "Tugas Gim Unity",
    "Kuis Dasar",
    "Ujian Tengah Semester",
    "Nilai Akhir",
  ]);
  // Budi has missing act_2 -> cell is "" and Nilai Akhir is ""
  assert.equal(visibleRows[2][3], "");
  assert.equal(visibleRows[2][7], "");

  // Parse back and verify distinct activityIds for duplicate names
  const parsed = parseRaporExcelWorkbook(buffer);
  assert.equal(parsed.valid, true);
  assert.equal(parsed.parsedRows?.length, 2);
  assert.equal(parsed.parsedRows?.[0].activityScores[0].activityId, "act_1");
  assert.equal(parsed.parsedRows?.[0].activityScores[0].score, 85);
  assert.equal(parsed.parsedRows?.[0].activityScores[2].activityId, "act_3");
  assert.equal(parsed.parsedRows?.[0].activityScores[2].score, 80);

  // Strip hidden metadata -> must be rejected
  const strippedWb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(strippedWb, workbook.Sheets[RAPOR_DATA_SHEET_NAME], RAPOR_DATA_SHEET_NAME);
  const strippedBuf = XLSX.write(strippedWb, { type: "buffer", bookType: "xlsx" });
  const strippedParsed = parseRaporExcelWorkbook(strippedBuf);
  assert.equal(strippedParsed.valid, false);
  assert.ok(strippedParsed.errors[0].includes(RAPOR_META_SHEET_NAME));
}

// 6. Kepsek analytics: subject averages & Top 5 rombel ranking with ties
{
  const subjAvgs = computeSubjectAveragesFromGrades([
    { subjectId: "s1", subjectName: "Matematika", rombelId: "r1", studentId: "u1", finalGrade: 80 },
    { subjectId: "s1", subjectName: "Matematika", rombelId: "r2", studentId: "u2", finalGrade: 90 },
    { subjectId: "s1", subjectName: "Matematika", rombelId: "r2", studentId: "u3", finalGrade: null },
  ]);
  assert.equal(subjAvgs[0].averageGrade, 85);
  assert.equal(subjAvgs[0].studentCount, 2);
  assert.equal(subjAvgs[0].rombelCount, 2);

  const top = computeTopRombelRankings(
    [
      { rombelId: "r1", rombelName: "X RPL 1", grade: "10", departmentName: "RPL", studentId: "u1", subjectId: "s1", finalGrade: 90 },
      { rombelId: "r2", rombelName: "X RPL 2", grade: "10", departmentName: "RPL", studentId: "u2", subjectId: "s1", finalGrade: 90 },
      { rombelId: "r3", rombelName: "XI TKJ 1", grade: "11", departmentName: "TKJ", studentId: "u3", subjectId: "s1", finalGrade: 82 },
      { rombelId: "r4", rombelName: "XII MM 1", grade: "12", departmentName: "MM", studentId: "u4", subjectId: "s1", finalGrade: null },
    ],
    5
  );
  assert.equal(top.length, 3); // r4 excluded because no valid grades
  assert.equal(top[0].rank, 1);
  assert.equal(top[0].isTied, true);
  assert.equal(top[1].rank, 1);
  assert.equal(top[2].rank, 3);
}

console.log("ALL RAPOR & KEPSEK UNIT TESTS PASSED!");
