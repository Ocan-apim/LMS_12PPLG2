import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { ROLE_NAV } from "../src/lib/navigation.ts";
import {
  collectDistinctSubjectIdsForTeacher,
  resolveRombelAssignments,
} from "../src/lib/penugasan-mapel-2-pure.ts";
import {
  buildSubjectApplicabilityMongoFilter,
  isSubjectApplicableTo,
} from "../src/lib/subject-classification.ts";

test("A. Sidebar contains both Penugasan Mapel (unchanged) and Penugasan Mapel 2", () => {
  const pm1 = ROLE_NAV.admin.find(
    (item) => item.href === "/admin/teacher-assignments"
  );
  const pm2 = ROLE_NAV.admin.find(
    (item) => item.href === "/admin/teacher-assignments-2"
  );

  assert.ok(pm1, "Original Penugasan Mapel must remain in sidebar");
  assert.equal(pm1.label, "Penugasan Mapel");
  assert.ok(pm2, "Penugasan Mapel 2 must appear in sidebar");
  assert.equal(pm2.label, "Penugasan Mapel 2");
});

test("D & E. Default assignment, rombel overrides, default change, restore, and new rombel inheritance", () => {
  const missF = { _id: "t-f", name: "Miss F", kodeGuru: "04" };
  const missC = { _id: "t-c", name: "Miss C", kodeGuru: "22" };
  const missA = { _id: "t-a", name: "Miss A", kodeGuru: "88" };

  const initialRombels = [
    { _id: "c-1", name: "XII PPLG 1", grade: "12" },
    { _id: "c-2", name: "XII PPLG 2", grade: "12" },
  ];

  // 1. Initial default: Miss F -> covers all rombels
  const step1 = resolveRombelAssignments({
    rombels: initialRombels,
    defaultTeacher: missF,
    overridesByClassId: new Map(),
  });
  assert.equal(step1[0].assignedTeacher?._id, "t-f");
  assert.equal(step1[0].assignmentType, "DEFAULT");
  assert.equal(step1[1].assignedTeacher?._id, "t-f");
  assert.equal(step1[1].assignmentType, "DEFAULT");

  // 2. Override XII PPLG 2 -> Miss C
  const overrides = new Map([["c-2", missC]]);
  const step2 = resolveRombelAssignments({
    rombels: initialRombels,
    defaultTeacher: missF,
    overridesByClassId: overrides,
  });
  assert.equal(step2[0].assignedTeacher?._id, "t-f");
  assert.equal(step2[0].assignmentType, "DEFAULT");
  assert.equal(step2[1].assignedTeacher?._id, "t-c");
  assert.equal(step2[1].assignmentType, "OVERRIDE");

  // 3. Change default Miss F -> Miss A; XII PPLG 1 updates, XII PPLG 2 keeps Miss C
  const step3 = resolveRombelAssignments({
    rombels: initialRombels,
    defaultTeacher: missA,
    overridesByClassId: overrides,
  });
  assert.equal(step3[0].assignedTeacher?._id, "t-a");
  assert.equal(step3[0].assignmentType, "DEFAULT");
  assert.equal(step3[1].assignedTeacher?._id, "t-c");
  assert.equal(step3[1].assignmentType, "OVERRIDE");

  // 4. Add new rombel XII PPLG 3 -> automatically inherits Miss A
  const withNewRombel = [
    ...initialRombels,
    { _id: "c-3", name: "XII PPLG 3", grade: "12" },
  ];
  const step4 = resolveRombelAssignments({
    rombels: withNewRombel,
    defaultTeacher: missA,
    overridesByClassId: overrides,
  });
  assert.equal(step4[2].className, "XII PPLG 3");
  assert.equal(step4[2].assignedTeacher?._id, "t-a");
  assert.equal(step4[2].assignmentType, "DEFAULT");

  // 5. Remove override on XII PPLG 2 -> returns to Miss A
  overrides.delete("c-2");
  const step5 = resolveRombelAssignments({
    rombels: withNewRombel,
    defaultTeacher: missA,
    overridesByClassId: overrides,
  });
  assert.equal(step5[1].assignedTeacher?._id, "t-a");
  assert.equal(step5[1].assignmentType, "DEFAULT");
});

test("F. Distinct subject count does not inflate from multiple rombels or overrides", () => {
  const distinct = collectDistinctSubjectIdsForTeacher({
    defaultSubjectIds: ["sub-kik", "sub-kik", "sub-mtk"],
    overrideSubjectIds: ["sub-kik"],
  });
  assert.deepEqual(distinct, ["sub-kik", "sub-mtk"]);
  assert.equal(distinct.length, 2);
});

test("G & H. Data isolation and Admin authorization in Penugasan Mapel 2 routes", () => {
  const root = process.cwd();
  const files = [
    "src/app/api/admin/teacher-assignments-2/route.ts",
    "src/app/api/admin/teacher-assignments-2/default/route.ts",
    "src/app/api/admin/teacher-assignments-2/override/route.ts",
    "src/lib/penugasan-mapel-2.ts",
  ];

  for (const rel of files) {
    const src = fs.readFileSync(path.join(root, rel), "utf8");
    assert.ok(
      !/\bAcademicAssignment\s*[.(]/.test(src),
      `${rel} must remain isolated from legacy AcademicAssignment`
    );
    assert.ok(
      !/\bCourseClass\s*[.(]/.test(src),
      `${rel} must not read or create CourseClass records`
    );
    if (rel.startsWith("src/app/api/")) {
      assert.ok(
        src.includes('requireRole("admin")'),
        `${rel} must enforce requireRole("admin")`
      );
    }
  }
});

test("I. Subject applicability includes Umum across all jurusan and restricts Khusus Jurusan by jurusan & jenjang", () => {
  const umumLegacyPwpb = {
    _id: "sub-pwpb",
    code: "PWPB",
    name: "PWPB",
    category: "Umum",
    grade: "10,12",
    isActive: true,
  };
  const umumStructured = {
    _id: "sub-mtk",
    code: "MTK",
    name: "Matematika",
    category: "Umum",
    applicableGrades: [10, 12],
    isActive: true,
  };
  const umumMissingCategory = {
    _id: "sub-missing-cat",
    code: "PKN",
    name: "PKN",
    category: null,
    applicableGrades: [10, 12],
    isActive: true,
  };
  const khususPplg = {
    _id: "sub-bd",
    code: "BD",
    name: "BASIS DATA",
    category: "Khusus Jurusan",
    departmentId: "dept-pplg",
    applicableGrades: [10, 11, 12],
    isActive: true,
  };
  const khususPplgXiXii = {
    _id: "sub-kik",
    code: "KIK",
    name: "KIK",
    category: "Khusus Jurusan",
    departmentId: "dept-pplg",
    applicableGrades: [11, 12],
    isActive: true,
  };

  // Matrix from Section 7:
  // Umum (X, XII) -> PPLG X: Visible, MPLB X: Visible, TJKT XII: Visible, PPLG XI: Hidden
  for (const sub of [umumLegacyPwpb, umumStructured, umumMissingCategory]) {
    assert.equal(isSubjectApplicableTo(sub, { departmentId: "dept-pplg", grade: 10 }), true);
    assert.equal(isSubjectApplicableTo(sub, { departmentId: "dept-mplb", grade: 10 }), true);
    assert.equal(isSubjectApplicableTo(sub, { departmentId: "dept-tjkt", grade: 12 }), true);
    assert.equal(isSubjectApplicableTo(sub, { departmentId: "dept-pplg", grade: 11 }), false);
  }

  // Khusus Jurusan (PPLG; X, XI, XII) -> PPLG X: Visible, MPLB X: Hidden, PPLG XI: Visible
  assert.equal(isSubjectApplicableTo(khususPplg, { departmentId: "dept-pplg", grade: 10 }), true);
  assert.equal(isSubjectApplicableTo(khususPplg, { departmentId: "dept-mplb", grade: 10 }), false);
  assert.equal(isSubjectApplicableTo(khususPplg, { departmentId: "dept-pplg", grade: 11 }), true);

  // Khusus Jurusan (PPLG; XI, XII) -> PPLG X: Hidden
  assert.equal(isSubjectApplicableTo(khususPplgXiXii, { departmentId: "dept-pplg", grade: 10 }), false);
  assert.equal(isSubjectApplicableTo(khususPplgXiXii, { departmentId: "dept-pplg", grade: 11 }), true);
});

test("J. Mongo applicability filter supports comma-separated legacy grade and non-special categories", () => {
  const filter = buildSubjectApplicabilityMongoFilter({
    departmentId: "dept-pplg",
    grade: 10,
  });

  assert.equal(filter.isActive, true);
  const andList = filter.$and;
  assert.ok(Array.isArray(andList) && andList.length === 2);

  const [gradeCondition, categoryCondition] = andList;
  const gradeJson = JSON.stringify(gradeCondition);
  assert.ok(gradeJson.includes("applicableGrades"), "Must check applicableGrades");
  assert.ok(gradeJson.includes("(^|[,\\\\s])10([,\\\\s]|$)"), "Must match token 10 in comma-separated legacy grade");

  const catJson = JSON.stringify(categoryCondition);
  assert.ok(catJson.includes("$nin"), "Must match Umum and non-special categories without departmentId filter");
  assert.ok(catJson.includes("dept-pplg"), "Must restrict Khusus Jurusan/Kejuruan to selected departmentId");
});
