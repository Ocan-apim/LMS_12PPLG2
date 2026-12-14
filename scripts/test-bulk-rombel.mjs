import assert from "node:assert/strict";
import {
  generateNextRombels,
  generateRombelName,
  normalizeGrade,
} from "../src/lib/bulk-rombel.ts";
import { ROLE_NAV } from "../src/lib/navigation.ts";

// 1. Test normalizeGrade & generateRombelName
assert.deepEqual(normalizeGrade("10"), { grade: "10", roman: "X" });
assert.deepEqual(normalizeGrade("XI"), { grade: "11", roman: "XI" });
assert.equal(normalizeGrade("99"), null);
assert.equal(generateRombelName("10", "pplg", 1), "X PPLG 1");
assert.equal(generateRombelName("11", "TJKT", 3), "XI TJKT 3");

// 2. Test fresh group generation (4 rombels)
const fresh = generateNextRombels({
  grade: "10",
  departmentId: "dept-pplg",
  departmentCode: "PPLG",
  count: 4,
  existingClasses: [],
});
assert.deepEqual(fresh, [
  { parallelNumber: 1, name: "X PPLG 1" },
  { parallelNumber: 2, name: "X PPLG 2" },
  { parallelNumber: 3, name: "X PPLG 3" },
  { parallelNumber: 4, name: "X PPLG 4" },
]);

// 3. Test continuing from existing X PPLG 1, X PPLG 2
const continued = generateNextRombels({
  grade: "10",
  departmentId: "dept-pplg",
  departmentCode: "PPLG",
  count: 2,
  existingClasses: [
    { name: "X PPLG 1", grade: "10", departmentId: "dept-pplg", parallelNumber: 1, isActive: true },
    { name: "X PPLG 2", grade: "10", departmentId: "dept-pplg", parallelNumber: 2, isActive: true },
    { name: "XI PPLG 1", grade: "11", departmentId: "dept-pplg", parallelNumber: 1, isActive: true },
  ],
});
assert.deepEqual(continued, [
  { parallelNumber: 3, name: "X PPLG 3" },
  { parallelNumber: 4, name: "X PPLG 4" },
]);

// 4. Test skipping archived/existing gap numbers without reactivation
const withArchived = generateNextRombels({
  grade: "10",
  departmentId: "dept-pplg",
  departmentCode: "PPLG",
  count: 2,
  existingClasses: [
    { name: "X PPLG 1", grade: "10", departmentId: "dept-pplg", parallelNumber: 1, isActive: true },
    { name: "X PPLG 3", grade: "10", departmentId: "dept-pplg", parallelNumber: 3, isActive: false },
  ],
});
assert.deepEqual(withArchived, [
  { parallelNumber: 4, name: "X PPLG 4" },
  { parallelNumber: 5, name: "X PPLG 5" },
]);

// 5. Test Admin sidebar navigation ordering
const adminLabels = ROLE_NAV.admin.slice(1, 5).map((item) => ({
  label: item.label,
  href: item.href,
}));
assert.deepEqual(adminLabels, [
  { label: "Manajemen Akun", href: "/admin/accounts" },
  { label: "Manajemen Jurusan", href: "/admin/departments" },
  { label: "Manajemen Kelas", href: "/admin/classes" },
  { label: "Mata Pelajaran", href: "/admin/subjects" },
]);

console.log("All bulk rombel & sidebar navigation tests passed!");
