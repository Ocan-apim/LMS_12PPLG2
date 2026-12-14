function roundTwo(value: number): number {
  return Math.round((value + Number.EPSILON) * 100) / 100;
}

export interface SubjectGradeInput {
  subjectId: string;
  subjectName: string;
  subjectCode?: string;
  rombelId?: string;
  studentId: string;
  finalGrade: number | null | undefined;
}

export interface SubjectAverageSummary {
  subjectId: string;
  subjectName: string;
  subjectCode: string;
  averageGrade: number | null;
  studentCount: number;
  rombelCount: number;
  hasSufficientData: boolean;
}

export function computeSubjectAveragesFromGrades(
  records: SubjectGradeInput[],
  allSubjects?: Array<{ _id: string; name: string; code?: string }>
): SubjectAverageSummary[] {
  // Deduplicate by (subjectId, studentId, rombelId) -> if same student appears once per subject, average across all valid student-subject records
  const subjectBuckets = new Map<
    string,
    {
      subjectName: string;
      subjectCode: string;
      studentScores: Map<string, number[]>;
      rombels: Set<string>;
    }
  >();

  if (allSubjects) {
    for (const s of allSubjects) {
      subjectBuckets.set(String(s._id), {
        subjectName: s.name,
        subjectCode: s.code || "",
        studentScores: new Map(),
        rombels: new Set(),
      });
    }
  }

  for (const rec of records) {
    if (
      typeof rec.finalGrade !== "number" ||
      !Number.isFinite(rec.finalGrade)
    ) {
      continue;
    }
    const sId = String(rec.subjectId);
    if (!subjectBuckets.has(sId)) {
      subjectBuckets.set(sId, {
        subjectName: rec.subjectName,
        subjectCode: rec.subjectCode || "",
        studentScores: new Map(),
        rombels: new Set(),
      });
    }
    const bucket = subjectBuckets.get(sId)!;
    if (rec.rombelId) bucket.rombels.add(String(rec.rombelId));
    const stId = String(rec.studentId);
    if (!bucket.studentScores.has(stId)) {
      bucket.studentScores.set(stId, []);
    }
    bucket.studentScores.get(stId)!.push(rec.finalGrade);
  }

  const results: SubjectAverageSummary[] = [];
  for (const [subjectId, bucket] of subjectBuckets.entries()) {
    const studentAverages: number[] = [];
    for (const scores of bucket.studentScores.values()) {
      const stMean = scores.reduce((a, b) => a + b, 0) / scores.length;
      studentAverages.push(stMean);
    }
    const studentCount = studentAverages.length;
    const hasSufficientData = studentCount > 0;
    const averageGrade = hasSufficientData
      ? roundTwo(
          studentAverages.reduce((a, b) => a + b, 0) / studentCount
        )
      : null;

    results.push({
      subjectId,
      subjectName: bucket.subjectName,
      subjectCode: bucket.subjectCode,
      averageGrade,
      studentCount,
      rombelCount: bucket.rombels.size,
      hasSufficientData,
    });
  }

  return results.sort((a, b) => {
    if (a.hasSufficientData !== b.hasSufficientData) {
      return a.hasSufficientData ? -1 : 1;
    }
    if (
      a.averageGrade !== null &&
      b.averageGrade !== null &&
      a.averageGrade !== b.averageGrade
    ) {
      return b.averageGrade - a.averageGrade;
    }
    return a.subjectName.localeCompare(b.subjectName, "id");
  });
}

export interface RombelGradeInput {
  rombelId: string;
  rombelName: string;
  grade: string;
  departmentName?: string;
  studentId: string;
  subjectId?: string;
  finalGrade: number | null | undefined;
}

export interface TopRombelRankEntry {
  rank: number;
  isTied: boolean;
  rombelId: string;
  rombelName: string;
  grade: string;
  departmentName: string;
  averageGrade: number;
  studentCount: number;
}

export function computeTopRombelRankings(
  records: RombelGradeInput[],
  limit = 5
): TopRombelRankEntry[] {
  const rombelBuckets = new Map<
    string,
    {
      rombelName: string;
      grade: string;
      departmentName: string;
      // Map studentId -> Map<subjectKey, score> so duplicate (student, subject) records are never counted twice
      students: Map<string, Map<string, number>>;
    }
  >();

  for (const rec of records) {
    if (
      typeof rec.finalGrade !== "number" ||
      !Number.isFinite(rec.finalGrade) ||
      !rec.rombelId
    ) {
      continue;
    }
    const rId = String(rec.rombelId);
    if (!rombelBuckets.has(rId)) {
      rombelBuckets.set(rId, {
        rombelName: rec.rombelName,
        grade: rec.grade,
        departmentName: rec.departmentName || "-",
        students: new Map(),
      });
    }
    const bucket = rombelBuckets.get(rId)!;
    const stId = String(rec.studentId);
    if (!bucket.students.has(stId)) {
      bucket.students.set(stId, new Map());
    }
    const subjKey = String(rec.subjectId || "default");
    bucket.students.get(stId)!.set(subjKey, rec.finalGrade);
  }

  const unsorted: Array<Omit<TopRombelRankEntry, "rank" | "isTied">> = [];
  for (const [rombelId, bucket] of rombelBuckets.entries()) {
    const studentAverages: number[] = [];
    for (const subjMap of bucket.students.values()) {
      const vals = Array.from(subjMap.values());
      if (vals.length > 0) {
        studentAverages.push(vals.reduce((a, b) => a + b, 0) / vals.length);
      }
    }
    if (studentAverages.length === 0) continue;

    const averageGrade = roundTwo(
      studentAverages.reduce((a, b) => a + b, 0) / studentAverages.length
    );

    unsorted.push({
      rombelId,
      rombelName: bucket.rombelName,
      grade: bucket.grade,
      departmentName: bucket.departmentName,
      averageGrade,
      studentCount: studentAverages.length,
    });
  }

  unsorted.sort((a, b) => {
    if (b.averageGrade !== a.averageGrade) {
      return b.averageGrade - a.averageGrade;
    }
    if (b.studentCount !== a.studentCount) {
      return b.studentCount - a.studentCount;
    }
    return a.rombelName.localeCompare(b.rombelName, "id");
  });

  // Standard competition ranking (1, 1, 3)
  const scoreFreq = new Map<number, number>();
  for (const item of unsorted) {
    scoreFreq.set(item.averageGrade, (scoreFreq.get(item.averageGrade) || 0) + 1);
  }

  const ranked: TopRombelRankEntry[] = [];
  let currentRank = 1;
  for (let i = 0; i < unsorted.length; i++) {
    if (i > 0 && unsorted[i].averageGrade < unsorted[i - 1].averageGrade) {
      currentRank = i + 1;
    }
    ranked.push({
      ...unsorted[i],
      rank: currentRank,
      isTied: (scoreFreq.get(unsorted[i].averageGrade) || 0) > 1,
    });
  }

  return ranked.slice(0, limit);
}
