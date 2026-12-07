import assert from "node:assert/strict";
import * as XLSX from "xlsx";
import {
  ADMIN_STUDENT_EXPORT_HEADERS,
  ADMIN_TEACHER_EXPORT_HEADERS,
  TEACHER_IMPORT_HEADERS,
  buildAdminStudentsExportWorkbook,
  buildAdminTeachersExportWorkbook,
  buildTeacherImportTemplateWorkbook,
  validateTeacherImportRows,
} from "../src/lib/admin-excel.ts";
import {
  TEACHER_ACTIVITY_LABELS,
  dedupeAndSortTeacherActivities,
  filterTeacherActivities,
} from "../src/lib/teacher-activity-pure.ts";
import { ROLE_NAV } from "../src/lib/navigation.ts";

let passed = 0;
function test(name, fn) {
  fn();
  passed++;
  console.log(`PASS: ${name}`);
}

const subjects = [
  { id: "sub-bd", name: "Basis Data", code: "BD" },
  { id: "sub-pw", name: "Pemrograman Web", code: "PW" },
  { id: "sub-mtk", name: "Matematika", code: "MTK" },
];

const rombels = [
  { id: "cls-1", name: "XI PPLG 2", homeroomTeacherId: null, homeroomTeacherName: null },
  { id: "cls-2", name: "XII DKV 1", homeroomTeacherId: "guru-99", homeroomTeacherName: "Pak Andi" },
  { id: "cls-3", name: "X TJKT 3", homeroomTeacherId: null, homeroomTeacherName: null },
];

test("Admin Student Export generates valid xlsx with required columns and leading zeros", () => {
  const buf = buildAdminStudentsExportWorkbook([
    {
      name: "Budi Santoso",
      gender: "Laki-laki",
      birthPlace: "Bandung",
      birthDate: "2008-03-14T00:00:00.000Z",
      address: "Jl. Merdeka No. 10, Bandung",
      nisn: "0051234567",
      nis: "021234",
      className: "XI PPLG 2",
      departmentLabel: "PPLG",
      email: "budi@siswa.learnix.sch.id",
      academicYear: "2025/2026",
    },
  ]);
  const wb = XLSX.read(buf, { type: "buffer" });
  assert.ok(wb.SheetNames.includes("Data Siswa"));
  const rows = XLSX.utils.sheet_to_json(wb.Sheets["Data Siswa"], { header: 1, raw: false });
  assert.deepEqual(rows[0], [...ADMIN_STUDENT_EXPORT_HEADERS]);
  assert.equal(rows[1][0], "Budi Santoso");
  assert.equal(rows[1][1], "Laki-laki");
  assert.equal(rows[1][2], "Bandung");
  assert.equal(rows[1][3], "14/03/2008");
  assert.equal(rows[1][4], "Jl. Merdeka No. 10, Bandung");
  assert.equal(rows[1][5], "0051234567");
  assert.equal(rows[1][6], "021234");
});

test("Admin Student & Teacher Export handle empty records gracefully", () => {
  const sBuf = buildAdminStudentsExportWorkbook([]);
  const sWb = XLSX.read(sBuf, { type: "buffer" });
  const sRows = XLSX.utils.sheet_to_json(sWb.Sheets["Data Siswa"], { header: 1 });
  assert.equal(sRows.length, 1);
  assert.deepEqual(sRows[0], [...ADMIN_STUDENT_EXPORT_HEADERS]);

  const tBuf = buildAdminTeachersExportWorkbook([]);
  const tWb = XLSX.read(tBuf, { type: "buffer" });
  const tRows = XLSX.utils.sheet_to_json(tWb.Sheets["Data Guru"], { header: 1 });
  assert.equal(tRows.length, 1);
  assert.deepEqual(tRows[0], [...ADMIN_TEACHER_EXPORT_HEADERS]);
});

test("Admin Teacher Export represents multi-subject teacher in a single row", () => {
  const buf = buildAdminTeachersExportWorkbook([
    {
      name: "Budi Santoso",
      degree: "S.Kom",
      nip: "0019876543",
      email: "budi.santoso@learnix.sch.id",
      loginUsername: "budi.santoso",
      subjectsSummary: "Basis Data, Pemrograman Web",
      rombelsSummary: "XI PPLG 2, XII DKV 1",
      homeroomClassName: "XI PPLG 2",
      phone: "08123456789",
      joinYearLabel: "2022",
      activationStatusLabel: "Sudah Aktivasi",
    },
  ]);
  const wb = XLSX.read(buf, { type: "buffer" });
  const rows = XLSX.utils.sheet_to_json(wb.Sheets["Data Guru"], { header: 1, raw: false });
  assert.equal(rows.length, 2);
  assert.equal(rows[1][2], "0019876543");
  assert.equal(rows[1][5], "Basis Data, Pemrograman Web");
  assert.equal(rows[1][7], "XI PPLG 2");
});

test("Teacher Import template includes Template Guru, Petunjuk Pengisian, and Referensi Mapel & Rombel", () => {
  const buf = buildTeacherImportTemplateWorkbook({
    subjects: subjects.map((s) => ({ name: s.name, code: s.code, category: "Kejuruan" })),
    rombels: rombels.map((r) => ({ name: r.name, grade: "XI", homeroomTeacherName: r.homeroomTeacherName })),
  });
  const wb = XLSX.read(buf, { type: "buffer" });
  assert.deepEqual(wb.SheetNames, [
    "Template Guru",
    "Petunjuk Pengisian",
    "Referensi Mapel & Rombel",
  ]);
  const tplRows = XLSX.utils.sheet_to_json(wb.Sheets["Template Guru"], { header: 1 });
  assert.deepEqual(tplRows[0], [...TEACHER_IMPORT_HEADERS]);
  const refRows = XLSX.utils.sheet_to_json(wb.Sheets["Referensi Mapel & Rombel"], { header: 1 });
  assert.ok(refRows.some((r) => r[0] === "Basis Data"));
  assert.ok(refRows.some((r) => r[3] === "XI PPLG 2"));
});

test("Teacher Import validator groups multi-subject rows by NIP cleanly", () => {
  const summary = validateTeacherImportRows(
    [
      { rowNumber: 2, namaGuru: "Budi Santoso", nip: "1987654321", mataPelajaran: "Basis Data", waliKelas: "XI PPLG 2" },
      { rowNumber: 3, namaGuru: "Budi Santoso", nip: "1987654321", mataPelajaran: "Pemrograman Web", waliKelas: "XI PPLG 2" },
      { rowNumber: 4, namaGuru: "Siti Rahma", nip: "1987654322", mataPelajaran: "Matematika", waliKelas: "" },
    ],
    {
      existingUsersByNip: new Map(),
      subjects,
      rombels,
    }
  );
  assert.equal(summary.canCommit, true);
  assert.equal(summary.totalRows, 3);
  assert.equal(summary.totalTeachers, 2);
  assert.equal(summary.newTeacherCount, 2);
  const budi = summary.groups.find((g) => g.nip === "1987654321");
  assert.ok(budi);
  assert.deepEqual(budi.newSubjectNames, ["Basis Data", "Pemrograman Web"]);
  assert.equal(budi.waliKelasName, "XI PPLG 2");
  assert.equal(budi.waliKelasAction, "assign");
});

test("Teacher Import validator rejects misspelled subjects without fuzzy matching", () => {
  const summary = validateTeacherImportRows(
    [
      { rowNumber: 2, namaGuru: "Rina Sari", nip: "1987000111", mataPelajaran: "Basis Dataa", waliKelas: "" },
    ],
    {
      existingUsersByNip: new Map(),
      subjects,
      rombels,
    }
  );
  assert.equal(summary.canCommit, false);
  assert.equal(summary.invalidRows, 1);
  assert.ok(summary.rows[0].fieldErrors.mataPelajaran);
});

test("Teacher Import validator detects duplicate subject rows for the same NIP", () => {
  const summary = validateTeacherImportRows(
    [
      { rowNumber: 2, namaGuru: "Dodi", nip: "1987000222", mataPelajaran: "Matematika", waliKelas: "" },
      { rowNumber: 3, namaGuru: "Dodi", nip: "1987000222", mataPelajaran: "Matematika", waliKelas: "" },
    ],
    {
      existingUsersByNip: new Map(),
      subjects,
      rombels,
    }
  );
  assert.equal(summary.canCommit, false);
  assert.equal(summary.groups[0].isValid, false);
});

test("Teacher Import validator blocks overwriting unrelated teacher account or occupied Wali Kelas", () => {
  const existingUsersByNip = new Map([
    [
      "1987000333",
      {
        id: "u-existing",
        name: "Guru Asli",
        nip: "1987000333",
        role: "guru",
        subjectIds: ["sub-bd"],
        homeroomClassId: null,
        homeroomClassName: null,
      },
    ],
  ]);

  const conflictSummary = validateTeacherImportRows(
    [
      { rowNumber: 2, namaGuru: "Orang Lain", nip: "1987000333", mataPelajaran: "Matematika", waliKelas: "XII DKV 1" },
    ],
    { existingUsersByNip, subjects, rombels }
  );
  assert.equal(conflictSummary.canCommit, false);
  assert.equal(conflictSummary.groups[0].action, "error");

  const validUpdateSummary = validateTeacherImportRows(
    [
      { rowNumber: 2, namaGuru: "Guru Asli", nip: "1987000333", mataPelajaran: "Matematika", waliKelas: "X TJKT 3" },
    ],
    { existingUsersByNip, subjects, rombels }
  );
  assert.equal(validUpdateSummary.canCommit, true);
  assert.equal(validUpdateSummary.existingTeacherUpdateCount, 1);
  assert.deepEqual(validUpdateSummary.groups[0].newSubjectNames, ["Matematika"]);
});

test("Teacher activity deduplication prefers audit_log for create events and keeps updates distinct", () => {
  const audit = [
    {
      id: "log-1",
      source: "audit_log",
      teacherId: "g1",
      teacherName: "Budi",
      activityType: "create_assignment",
      activityLabel: TEACHER_ACTIVITY_LABELS.create_assignment,
      subjectId: "s1",
      subjectName: "Basis Data",
      courseClassId: "c1",
      courseClassName: "Basis Data XI PPLG 2",
      rombelId: "r1",
      rombelName: "XI PPLG 2",
      academicYear: "2025/2026",
      recordType: "assignment",
      recordId: "asg-1",
      recordTitle: "Tugas ERD",
      description: 'Membuat tugas "Tugas ERD"',
      timestamp: "2026-04-01T08:00:00.000Z",
    },
    {
      id: "log-2",
      source: "audit_log",
      teacherId: "g1",
      teacherName: "Budi",
      activityType: "update_assignment",
      activityLabel: TEACHER_ACTIVITY_LABELS.update_assignment,
      subjectId: "s1",
      subjectName: "Basis Data",
      courseClassId: "c1",
      courseClassName: "Basis Data XI PPLG 2",
      rombelId: "r1",
      rombelName: "XI PPLG 2",
      academicYear: "2025/2026",
      recordType: "assignment",
      recordId: "asg-1",
      recordTitle: "Tugas ERD",
      description: 'Memperbarui tugas "Tugas ERD"',
      timestamp: "2026-04-02T09:00:00.000Z",
    },
  ];
  const historical = [
    {
      ...audit[0],
      id: "hist-asg-asg-1",
      source: "historical_record",
    },
  ];

  const merged = dedupeAndSortTeacherActivities(audit, historical);
  assert.equal(merged.length, 2);
  assert.equal(merged[0].id, "log-2");
  assert.equal(merged[1].source, "audit_log");

  const filteredByType = filterTeacherActivities(merged, { activityType: "update_assignment" });
  assert.equal(filteredByType.length, 1);
  assert.equal(filteredByType[0].id, "log-2");

  const filteredByDate = filterTeacherActivities(merged, {
    startDate: "2026-04-02",
    endDate: "2026-04-02",
  });
  assert.equal(filteredByDate.length, 1);
});

test("Role navigation matches Admin, Kepsek, and Kurikulum requirements", () => {
  assert.ok(!ROLE_NAV.admin.some((n) => n.href.includes("grades/subjects") || n.href.includes("nilai-mapel")));
  assert.ok(ROLE_NAV.kepsek.some((n) => n.href === "/kepsek/classes"));
  assert.ok(ROLE_NAV.kurikulum.some((n) => n.href === "/kurikulum/teacher-activities"));
  assert.ok(!ROLE_NAV.kurikulum.some((n) => n.href === "/kurikulum/classes"));
});

console.log(`\nAll ${passed} Admin/Kepsek/Kurikulum tests passed.`);
