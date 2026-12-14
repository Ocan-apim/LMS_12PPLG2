import test from "node:test";
import assert from "node:assert/strict";
import * as XLSX from "xlsx";
import {
  buildSubjectImportTemplateWorkbook,
  validateSubjectImportData,
} from "../src/lib/subject-import.ts";
import {
  formatApplicableGradesLabel,
  getSubjectApplicableGrades,
  isSubjectApplicableTo,
  normalizeSubjectCategory,
  parseApplicableGrades,
} from "../src/lib/subject-classification.ts";

function buildContext() {
  return {
    existingSubjectsByCode: new Map([
      ["EXISTING", { id: "sub-existing", code: "EXISTING", name: "Mapel Lama" }],
    ]),
    departmentsByCode: new Map([
      ["PPLG", { id: "dept-pplg", code: "PPLG", name: "Pengembangan Perangkat Lunak & Gim" }],
      ["MPLB", { id: "dept-mplb", code: "MPLB", name: "Manajemen Perkantoran & Layanan Bisnis" }],
      ["TJKT", { id: "dept-tjkt", code: "TJKT", name: "Teknik Jaringan Komputer & Telekomunikasi" }],
      ["AKL", { id: "dept-akl", code: "AKL", name: "Akuntansi Keuangan Lembaga" }],
      ["DKV", { id: "dept-dkv", code: "DKV", name: "Desain Komunikasi Visual" }],
    ]),
    teachersByKodeGuru: new Map([
      ["04", { id: "t-04", name: "Guru Nol Empat", kodeGuru: "04", activeSubjectIds: [] }],
      ["22", { id: "t-22", name: "Guru Dua Dua", kodeGuru: "22", activeSubjectIds: [] }],
      ["67", { id: "t-67", name: "Guru Enam Tujuh", kodeGuru: "67", activeSubjectIds: [] }],
      ["88", { id: "t-88", name: "Guru Delapan Delapan", kodeGuru: "88", activeSubjectIds: [] }],
      ["91", { id: "t-91", name: "Guru Sembilan Satu", kodeGuru: "91", activeSubjectIds: [] }],
    ]),
    duplicateKodeGuruInDb: new Set(),
  };
}

test("A. Excel template has Jenjang column, correct order, and clean jurusan reference table", () => {
  const buf = buildSubjectImportTemplateWorkbook({
    departments: [
      { code: "PPLG" },
      { code: "MPLB" },
      { code: "TJKT" },
      { code: "AKL" },
      { code: "DKV" },
    ],
  });

  const wb = XLSX.read(buf, { type: "buffer", raw: false });
  assert.equal(wb.SheetNames[0], "Template Mapel");
  assert.equal(wb.SheetNames[1], "Petunjuk Pengisian");

  const ws = wb.Sheets["Template Mapel"];
  const aoa = XLSX.utils.sheet_to_json(ws, { header: 1, defval: "", raw: false });

  assert.deepEqual(aoa[0].slice(0, 5), [
    "Kode",
    "Nama Mata Pelajaran",
    "Kategori / Kode Jurusan",
    "Jenjang",
    "Guru Pengampu",
  ]);
  assert.equal(aoa[0][6], "Kode Jurusan");

  // Example rows demonstrate both Umum and Jurusan-specific subjects
  assert.equal(aoa[1][2], "Umum");
  assert.equal(aoa[1][3], "10,11,12");
  assert.equal(aoa[2][4], "04,67"); // leading zero preserved
  assert.equal(aoa[3][2], "PPLG");
  assert.equal(aoa[3][3], "11,12");

  // Reference table contains only jurusan codes (no Umum, no names)
  const refCodes = aoa.slice(1).map((r) => r[6]).filter(Boolean);
  assert.deepEqual(refCodes, ["PPLG", "MPLB", "TJKT", "AKL", "DKV"]);
  assert.ok(!refCodes.includes("Umum"));
});

test("B. Import validation covers all 12 cases and grade order normalization", () => {
  const ctx = buildContext();

  // Cases 1-4, 9, 12 + grade order independence (12,10,11)
  const validSummary = validateSubjectImportData({
    rows: [
      { rowNumber: 2, kode: "MTK", nama: "Matematika", kategoriJurusan: "Umum", jenjang: "10,11,12", guruPengampu: "88,91" },
      { rowNumber: 3, kode: "SEJ", nama: "Sejarah", kategoriJurusan: "Umum", jenjang: "11,12", guruPengampu: "04" },
      { rowNumber: 4, kode: "JPN", nama: "Bahasa Jepang", kategoriJurusan: "PPLG", jenjang: "11,12", guruPengampu: "22" },
      { rowNumber: 5, kode: "PRC", nama: "Korespondensi", kategoriJurusan: "MPLB", jenjang: "10", guruPengampu: "67" },
      { rowNumber: 6, kode: "PKN", nama: "PPKn", kategoriJurusan: "Umum", jenjang: "12,10,11", guruPengampu: "04" },
    ],
    context: ctx,
  });

  assert.equal(validSummary.canCommit, true);
  assert.equal(validSummary.validRows, 5);

  // Case 1 & 12: Umum with no jurusan
  assert.equal(validSummary.rows[0].category, "Umum");
  assert.equal(validSummary.rows[0].departmentId, null);
  assert.deepEqual(validSummary.rows[0].applicableGrades, [10, 11, 12]);

  // Case 2: Umum grades 11,12
  assert.equal(validSummary.rows[1].category, "Umum");
  assert.deepEqual(validSummary.rows[1].applicableGrades, [11, 12]);
  // Case 9: Teacher code 04 leading zero preserved
  assert.equal(validSummary.rows[1].resolvedTeachers[0].kodeGuru, "04");

  // Case 3: PPLG grades 11,12 -> Khusus Jurusan
  assert.equal(validSummary.rows[2].category, "Khusus Jurusan");
  assert.equal(validSummary.rows[2].departmentId, "dept-pplg");
  assert.deepEqual(validSummary.rows[2].applicableGrades, [11, 12]);

  // Case 4: MPLB grade 10 -> Khusus Jurusan
  assert.equal(validSummary.rows[3].category, "Khusus Jurusan");
  assert.equal(validSummary.rows[3].departmentId, "dept-mplb");
  assert.deepEqual(validSummary.rows[3].applicableGrades, [10]);

  // Order independence: 12,10,11 -> [10, 11, 12]
  assert.deepEqual(validSummary.rows[4].applicableGrades, [10, 11, 12]);

  // Invalid cases 5, 6, 7, 8, 10, 11 + duplicate subject code
  const invalidSummary = validateSubjectImportData({
    rows: [
      { rowNumber: 2, kode: "BADJUR", nama: "Test 5", kategoriJurusan: "XYZ", jenjang: "10", guruPengampu: "88" },
      { rowNumber: 3, kode: "BADGR13", nama: "Test 6", kategoriJurusan: "Umum", jenjang: "13", guruPengampu: "88" },
      { rowNumber: 4, kode: "EMPTYGR", nama: "Test 7", kategoriJurusan: "Umum", jenjang: "", guruPengampu: "88" },
      { rowNumber: 5, kode: "DUPGR", nama: "Test 8", kategoriJurusan: "Umum", jenjang: "10,10,12", guruPengampu: "88" },
      { rowNumber: 6, kode: "BADTCH", nama: "Test 10", kategoriJurusan: "Umum", jenjang: "10", guruPengampu: "99" },
      { rowNumber: 7, kode: "MALGR1", nama: "Test 11a", kategoriJurusan: "Umum", jenjang: "10,,11", guruPengampu: "88" },
      { rowNumber: 8, kode: "MALGR2", nama: "Test 11b", kategoriJurusan: "Umum", jenjang: "10;11", guruPengampu: "88" },
      { rowNumber: 9, kode: "EXISTING", nama: "Dup Code", kategoriJurusan: "Umum", jenjang: "10", guruPengampu: "88" },
    ],
    context: ctx,
  });

  assert.equal(invalidSummary.canCommit, false);
  assert.equal(invalidSummary.validRows, 0);
  assert.equal(invalidSummary.invalidRows, 8);
  assert.ok(invalidSummary.rows[0].fieldErrors.kategoriJurusan);
  assert.ok(invalidSummary.rows[1].fieldErrors.jenjang);
  assert.ok(invalidSummary.rows[2].fieldErrors.jenjang);
  assert.ok(invalidSummary.rows[3].fieldErrors.jenjang);
  assert.ok(invalidSummary.rows[4].fieldErrors.guruPengampu);
  assert.ok(invalidSummary.rows[5].fieldErrors.jenjang);
  assert.ok(invalidSummary.rows[6].fieldErrors.jenjang);
  assert.ok(invalidSummary.rows[7].fieldErrors.kode);
});

test("C. Applicability filtering supports Jurusan -> Tingkat -> Mata Pelajaran", () => {
  const subjects = [
    { code: "MTK", category: "Umum", applicableGrades: [10, 11, 12], isActive: true },
    { code: "PKK_XI", category: "Umum", applicableGrades: [10, 11], isActive: true },
    { code: "JPN", category: "Khusus Jurusan", departmentId: "dept-pplg", applicableGrades: [11, 12], isActive: true },
    { code: "KIK", category: "Khusus Jurusan", departmentId: "dept-pplg", applicableGrades: [12], isActive: true },
    { code: "BD_X", category: "Khusus Jurusan", departmentId: "dept-pplg", applicableGrades: [10], isActive: true },
    { code: "PRC", category: "Khusus Jurusan", departmentId: "dept-mplb", applicableGrades: [10, 12], isActive: true },
    // Legacy Kejuruan record compatibility
    { code: "LEGACY_PPLG", category: "Kejuruan", departmentId: "dept-pplg", grade: "Semua", isActive: true },
  ];

  const pplg12 = subjects
    .filter((s) => isSubjectApplicableTo(s, { departmentId: "dept-pplg", grade: 12 }))
    .map((s) => s.code);

  assert.deepEqual(pplg12, ["MTK", "JPN", "KIK", "LEGACY_PPLG"]);
  assert.ok(!pplg12.includes("PRC")); // MPLB-specific excluded
  assert.ok(!pplg12.includes("PKK_XI")); // only grades 10,11 excluded
  assert.ok(!pplg12.includes("BD_X")); // only grade 10 excluded

  const mplb10 = subjects
    .filter((s) => isSubjectApplicableTo(s, { departmentId: "dept-mplb", grade: 10 }))
    .map((s) => s.code);

  assert.deepEqual(mplb10, ["MTK", "PKK_XI", "PRC"]);

  assert.equal(formatApplicableGradesLabel([12, 10, 11]), "X, XI, XII");
  assert.equal(normalizeSubjectCategory("Kejuruan"), "Khusus Jurusan");
  assert.deepEqual(getSubjectApplicableGrades({ grade: "Semua" }), [10, 11, 12]);
  assert.deepEqual(parseApplicableGrades("12, 10").grades, [10, 12]);
});
