import assert from "node:assert/strict";
import {
  computeTeacherAssignmentContinuity,
  formatAcademicYearLabel,
  normalizeAngkatan,
  proposeNextGrade,
  resolveAcademicYearStatus,
  resolveDestinationClassroom,
  validatePromotionEntry,
} from "../src/lib/academic-year-pure.ts";
import { ROLE_NAV } from "../src/lib/navigation.ts";

// 1. AcademicYear status resolution
{
  assert.equal(resolveAcademicYearStatus({ isActive: true, status: "Persiapan" }), "Aktif");
  assert.equal(resolveAcademicYearStatus({ isActive: false, status: "Persiapan" }), "Persiapan");
  assert.equal(resolveAcademicYearStatus({ isActive: false, status: "Arsip" }), "Arsip");
  assert.equal(resolveAcademicYearStatus({ isActive: false }), "Arsip");
  assert.equal(formatAcademicYearLabel({ name: "2026/2027", semester: "Ganjil" }), "2026/2027 - Ganjil");
  assert.equal(normalizeAngkatan("2024/2025 - Genap"), "2024/2025");
}

// 2. Promotion proposals, automatic destination resolution & 3-action validation
{
  assert.deepEqual(proposeNextGrade("10"), { nextGrade: "11", isGraduatingCandidate: false });
  assert.deepEqual(proposeNextGrade("11"), { nextGrade: "12", isGraduatingCandidate: false });
  assert.deepEqual(proposeNextGrade("12"), { nextGrade: "LULUS", isGraduatingCandidate: true });

  const rombels = [
    { _id: "c_x_1", name: "X PPLG 1", grade: "10", departmentId: "d_pplg", departmentCode: "PPLG", parallelNumber: 1 },
    { _id: "c_x_2", name: "X PPLG 2", grade: "10", departmentId: "d_pplg", departmentCode: "PPLG", parallelNumber: 2 },
    { _id: "c_xi_1", name: "XI PPLG 1", grade: "11", departmentId: "d_pplg", departmentCode: "PPLG", parallelNumber: 1 },
    { _id: "c_xi_2", name: "XI PPLG 2", grade: "11", departmentId: "d_pplg", departmentCode: "PPLG", parallelNumber: 2 },
    { _id: "c_xii_1", name: "XII PPLG 1", grade: "12", departmentId: "d_pplg", departmentCode: "PPLG", parallelNumber: 1 },
  ];

  // X PPLG 1 -> XI PPLG 1
  const dest1 = resolveDestinationClassroom({
    sourceGrade: "10",
    sourceClassName: "X PPLG 1",
    sourceDepartmentId: "d_pplg",
    sourceDepartmentCode: "PPLG",
    sourceParallelNumber: 1,
    rombels,
  });
  assert.equal(dest1.destinationRombel?._id, "c_xi_1");
  assert.equal(dest1.expectedClassName, "XI PPLG 1");

  // X PPLG 2 -> XI PPLG 2
  const dest2 = resolveDestinationClassroom({
    sourceGrade: "10",
    sourceClassName: "X PPLG 2",
    sourceDepartmentId: "d_pplg",
    sourceDepartmentCode: "PPLG",
    sourceParallelNumber: 2,
    rombels,
  });
  assert.equal(dest2.destinationRombel?._id, "c_xi_2");

  // XI PPLG 1 -> XII PPLG 1
  const dest3 = resolveDestinationClassroom({
    sourceGrade: "11",
    sourceClassName: "XI PPLG 1",
    sourceDepartmentId: "d_pplg",
    sourceDepartmentCode: "PPLG",
    sourceParallelNumber: 1,
    rombels,
  });
  assert.equal(dest3.destinationRombel?._id, "c_xii_1");

  // XI PPLG 2 -> Missing XII PPLG 2
  const destMissing = resolveDestinationClassroom({
    sourceGrade: "11",
    sourceClassName: "XI PPLG 2",
    sourceDepartmentId: "d_pplg",
    sourceDepartmentCode: "PPLG",
    sourceParallelNumber: 2,
    rombels,
  });
  assert.equal(destMissing.destinationRombel, null);
  assert.equal(destMissing.expectedClassName, "XII PPLG 2");

  // Validation: valid naik_kelas
  assert.equal(
    validatePromotionEntry({
      action: "naik_kelas",
      sourceGrade: "10",
      targetClassId: "c_xi_1",
      expectedClassName: "XI PPLG 1",
    }).valid,
    true
  );

  // Validation: missing destination classroom
  assert.equal(
    validatePromotionEntry({
      action: "naik_kelas",
      sourceGrade: "11",
      targetClassId: "",
      expectedClassName: "XII PPLG 2",
    }).valid,
    false
  );

  // Validation: XII cannot Naik Kelas
  assert.equal(
    validatePromotionEntry({
      action: "naik_kelas",
      sourceGrade: "12",
      targetClassId: "",
    }).valid,
    false
  );

  // Validation: X/XI cannot Lulus
  assert.equal(
    validatePromotionEntry({
      action: "lulus",
      sourceGrade: "10",
    }).valid,
    false
  );

  // Validation: XII can Lulus
  assert.equal(
    validatePromotionEntry({
      action: "lulus",
      sourceGrade: "12",
    }).valid,
    true
  );

  // Validation: Pindah Keluar allowed for any grade
  assert.equal(
    validatePromotionEntry({
      action: "pindah_keluar",
      sourceGrade: "11",
    }).valid,
    true
  );

  // Validation: Disallowed legacy actions (tinggal_kelas, pindah_rombel, etc.)
  assert.equal(
    validatePromotionEntry({
      action: "tinggal_kelas",
      sourceGrade: "10",
      targetClassId: "c_x_2",
    }).valid,
    false
  );
}

// 3. Teacher assignment continuity
{
  const rows = computeTeacherAssignmentContinuity(
    [
      { subjectId: "sub1", classId: "c1", teacherId: "t1", subjectName: "Bahasa Indonesia", className: "X PPLG 1", teacherName: "Miss A" },
      { subjectId: "sub2", classId: "c1", teacherId: "t2", subjectName: "Matematika", className: "X PPLG 1", teacherName: "Mr B" },
      { subjectId: "sub3", classId: "c1", teacherId: "t3", subjectName: "PKN", className: "X PPLG 1", teacherName: "Mr C" },
    ],
    [
      { subjectId: "sub1", classId: "c1", teacherId: "t1", subjectName: "Bahasa Indonesia", className: "X PPLG 1", teacherName: "Miss A" },
      { subjectId: "sub2", classId: "c1", teacherId: "t4", subjectName: "Matematika", className: "X PPLG 1", teacherName: "Mr D" },
      { subjectId: "sub4", classId: "c1", teacherId: "t5", subjectName: "Informatika", className: "X PPLG 1", teacherName: "Miss E" },
    ]
  );

  const bySub = new Map(rows.map((r) => [r.subjectId, r.status]));
  assert.equal(bySub.get("sub1"), "Dipertahankan");
  assert.equal(bySub.get("sub2"), "Diubah");
  assert.equal(bySub.get("sub3"), "Dihapus");
  assert.equal(bySub.get("sub4"), "Baru");
}

// 4. Navigation check
{
  const adminNav = ROLE_NAV.admin.map((n) => n.href);
  assert.ok(adminNav.includes("/admin/academic-years"));
  assert.ok(adminNav.includes("/admin/academic-years/preparation"));
}

console.log("ALL ACADEMIC YEAR & PROMOTION UNIT TESTS PASSED!");
