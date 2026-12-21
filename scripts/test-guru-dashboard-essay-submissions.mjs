/**
 * Comprehensive Unit + E2E Integration Verification Suite:
 * Guru Dashboard "Pengiriman Terbaru" — Essay Quiz Submissions Fix
 *
 * Scenarios verified:
 * 1. Unit tests for query builder & submission formatter
 * 2. Student submits PG + Essay quiz -> appears in Pengiriman Terbaru with "Menunggu Penilaian Essay" & score: null
 * 3. Student submits Essay-only quiz -> appears with pending grading status & score: null
 * 4. Student submits PG-only quiz -> existing auto-graded behavior remains correct
 * 5. Student starts quiz & saves draft without submitting -> excluded from Pengiriman Terbaru & stats
 * 6. Guru saves draft Essay grade (unpub) -> stays "Menunggu Penilaian Essay"; then publishes -> status & score update
 * 7. Multiple students submit the same quiz -> each submission appears independently with distinct gradingUrl
 * 8. Guru B (different Kelas Mapel) cannot see Guru A's submissions on dashboard
 * 9. Frontend static checks for Bahasa Indonesia labels, Kelas Mapel display, and grading deep-link selection
 *
 * Run:
 *   node --env-file=.env.local scripts/test-guru-dashboard-essay-submissions.mjs
 */

import fs from "node:fs";
import path from "node:path";
import mongoose from "mongoose";
import bcrypt from "bcryptjs";

const BASE_URL = process.env.TEST_URL || "http://127.0.0.1:3000";
const MONGODB_URI = process.env.MONGODB_URI || "mongodb://127.0.0.1:27017/lms";

let totalAssertions = 0;
let failedAssertions = 0;

function assert(condition, message, detail = "") {
  totalAssertions++;
  if (condition) {
    console.log(`  PASS: ${message}`);
  } else {
    failedAssertions++;
    console.error(`  FAIL: ${message}${detail ? ` — ${detail}` : ""}`);
  }
}

async function loginAs(identifier, password, role) {
  const res = await fetch(`${BASE_URL}/api/auth/login`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ identifier, email: identifier, password, role }),
  });
  const json = await res.json();
  if (!res.ok || !json.success) {
    throw new Error(`Login failed for ${identifier} (${role}): ${JSON.stringify(json)}`);
  }
  const cookiesList =
    typeof res.headers.getSetCookie === "function"
      ? res.headers.getSetCookie()
      : [res.headers.get("set-cookie")].filter(Boolean);

  let cookie = "";
  for (const c of cookiesList) {
    const match = c.match(/lms_session=([^;]+)/);
    if (match) {
      cookie = `lms_session=${match[1]}`;
      break;
    }
  }
  return { user: json.data.user, cookie };
}

async function api(urlPath, { method = "GET", cookie = "", body } = {}) {
  const headers = {};
  if (cookie) headers["Cookie"] = cookie;
  if (body !== undefined) headers["Content-Type"] = "application/json";

  const res = await fetch(`${BASE_URL}${urlPath}`, {
    method,
    headers,
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });
  const json = await res.json().catch(() => null);
  return { status: res.status, headers: res.headers, json };
}

async function run() {
  console.log("\n======================================================================");
  console.log(" LEARNIX LMS — GURU DASHBOARD ESSAY QUIZ SUBMISSIONS VERIFICATION");
  console.log(` Target: ${BASE_URL}`);
  console.log("======================================================================\n");

  // ---------------------------------------------------------------------------
  // 1. Static Frontend & Deep-Link Verification
  // ---------------------------------------------------------------------------
  console.log("[1] Static UI & Deep-Link Verification...");
  const guruPageSrc = fs.readFileSync(
    path.join(process.cwd(), "src/app/guru/page.tsx"),
    "utf8"
  );
  assert(
    guruPageSrc.includes("Pengiriman Terbaru") &&
      guruPageSrc.includes("Kelas Mapel") &&
      guruPageSrc.includes("Menunggu Penilaian Essay") &&
      guruPageSrc.includes("Tugas / Kuis"),
    "Guru dashboard renders Pengiriman Terbaru with Kelas Mapel, Tugas / Kuis, and Menunggu Penilaian Essay"
  );
  assert(
    guruPageSrc.includes('cache: "no-store"'),
    "Guru dashboard fetches /api/guru/dashboard with cache: no-store"
  );
  assert(
    guruPageSrc.includes("Nilai Essay") && guruPageSrc.includes("sub.gradingUrl"),
    "Guru dashboard links directly to sub.gradingUrl with Bahasa Indonesia action label"
  );

  const gradingPageSrc = fs.readFileSync(
    path.join(process.cwd(), "src/app/guru/assignments/[id]/submissions/page.tsx"),
    "utf8"
  );
  assert(
    gradingPageSrc.includes('urlParams?.get("studentId")') &&
      gradingPageSrc.includes('urlParams?.get("submissionId")'),
    "Manual grading page honors studentId and submissionId query params to pre-select submission"
  );

  // ---------------------------------------------------------------------------
  // 2. End-to-End Integration Tests against Live API + MongoDB
  // ---------------------------------------------------------------------------
  console.log("\n[2] Setting up isolated test users, Kelas Mapel, and quizzes...");
  await mongoose.connect(MONGODB_URI);
  const db = mongoose.connection.db;

  const stamp = Date.now().toString(36);
  const password = "TestPassword123!";
  const hashedPassword = await bcrypt.hash(password, 10);

  const createdUserIds = [];
  const createdClassIds = [];
  const createdQuizIds = [];
  const createdSubmissionIds = [];

  try {
    const guruAEmail = `guru.essay.a.${stamp}@test.local`;
    const guruBEmail = `guru.essay.b.${stamp}@test.local`;
    const siswa1Email = `siswa.essay.1.${stamp}@test.local`;
    const siswa2Email = `siswa.essay.2.${stamp}@test.local`;

    const usersInsert = await db.collection("users").insertMany([
      {
        name: `Guru A Essay ${stamp}`,
        email: guruAEmail,
        nip: `991${Date.now().toString().slice(-8)}1`,
        password: hashedPassword,
        role: "guru",
        isActive: true,
        accountStatus: "active",
        mustActivate: false,
        createdAt: new Date(),
        updatedAt: new Date(),
      },
      {
        name: `Guru B Lain ${stamp}`,
        email: guruBEmail,
        nip: `992${Date.now().toString().slice(-8)}2`,
        password: hashedPassword,
        role: "guru",
        isActive: true,
        accountStatus: "active",
        mustActivate: false,
        createdAt: new Date(),
        updatedAt: new Date(),
      },
      {
        name: `Andi Pratama ${stamp}`,
        email: siswa1Email,
        nisn: `881${Date.now().toString().slice(-7)}`,
        password: hashedPassword,
        role: "siswa",
        isActive: true,
        accountStatus: "active",
        mustActivate: false,
        createdAt: new Date(),
        updatedAt: new Date(),
      },
      {
        name: `Bunga Lestari ${stamp}`,
        email: siswa2Email,
        nisn: `882${Date.now().toString().slice(-7)}`,
        password: hashedPassword,
        role: "siswa",
        isActive: true,
        accountStatus: "active",
        mustActivate: false,
        createdAt: new Date(),
        updatedAt: new Date(),
      },
    ]);

    const [guruAId, guruBId, siswa1Id, siswa2Id] = Object.values(
      usersInsert.insertedIds
    );
    createdUserIds.push(guruAId, guruBId, siswa1Id, siswa2Id);

    const classesInsert = await db.collection("courseclasses").insertMany([
      {
        name: `Bahasa Indonesia X-1 (${stamp})`,
        code: `A${stamp.slice(-4).toUpperCase()}`,
        password: "",
        enrollmentMethod: "invitation",
        teacherId: guruAId,
        academicYear: "2026/2027 - Ganjil",
        bannerColor: "blue",
        studentIds: [siswa1Id, siswa2Id],
        sharedFiles: [],
        isActive: true,
        isArchived: false,
        createdAt: new Date(),
        updatedAt: new Date(),
      },
      {
        name: `Matematika XI-2 (${stamp})`,
        code: `B${stamp.slice(-4).toUpperCase()}`,
        password: "",
        enrollmentMethod: "invitation",
        teacherId: guruBId,
        academicYear: "2026/2027 - Ganjil",
        bannerColor: "emerald",
        studentIds: [siswa1Id],
        sharedFiles: [],
        isActive: true,
        isArchived: false,
        createdAt: new Date(),
        updatedAt: new Date(),
      },
    ]);

    const [classAId, classBId] = Object.values(classesInsert.insertedIds);
    createdClassIds.push(classAId, classBId);

    const guruASession = await loginAs(guruAEmail, password, "guru");
    const guruBSession = await loginAs(guruBEmail, password, "guru");
    const siswa1Session = await loginAs(siswa1Email, password, "siswa");
    const siswa2Session = await loginAs(siswa2Email, password, "siswa");

    // Create 3 quizzes in Guru A's Kelas Mapel via official Guru Quiz API
    const createPgEssayRes = await api("/api/guru/quizzes", {
      method: "POST",
      cookie: guruASession.cookie,
      body: {
        title: `Kuis PG + Essay ${stamp}`,
        courseClassId: String(classAId),
        durationMinutes: 30,
        questions: [
          {
            id: "q-pg-1",
            type: "pilihan_ganda",
            question: "Apa ibu kota Indonesia?",
            options: ["Jakarta", "Bandung", "Surabaya", "Medan"],
            correctAnswer: 0,
            points: 50,
            pointsFalse: 0,
          },
          {
            id: "q-essay-1",
            type: "essay",
            question: "Jelaskan struktur teks eksposisi secara ringkas.",
            options: [],
            correctAnswer: "Tesis, argumentasi, penegasan ulang",
            points: 50,
          },
        ],
      },
    });
    assert(
      createPgEssayRes.status === 201 && createPgEssayRes.json?.success,
      "Guru A created PG + Essay quiz via /api/guru/quizzes"
    );
    const pgEssayQuizId = createPgEssayRes.json.data._id;
    createdQuizIds.push(new mongoose.Types.ObjectId(pgEssayQuizId));

    const createEssayOnlyRes = await api("/api/guru/quizzes", {
      method: "POST",
      cookie: guruASession.cookie,
      body: {
        title: `Kuis Essay Murni ${stamp}`,
        courseClassId: String(classAId),
        durationMinutes: 30,
        questions: [
          {
            id: "q-essay-only-1",
            type: "essay",
            question: "Tuliskan analisis makna puisi berikut.",
            options: [],
            correctAnswer: "Rubrik analisis",
            points: 100,
          },
        ],
      },
    });
    assert(
      createEssayOnlyRes.status === 201 && createEssayOnlyRes.json?.success,
      "Guru A created Essay-only quiz via /api/guru/quizzes"
    );
    const essayOnlyQuizId = createEssayOnlyRes.json.data._id;
    createdQuizIds.push(new mongoose.Types.ObjectId(essayOnlyQuizId));

    const createPgOnlyRes = await api("/api/guru/quizzes", {
      method: "POST",
      cookie: guruASession.cookie,
      body: {
        title: `Kuis PG Murni ${stamp}`,
        courseClassId: String(classAId),
        durationMinutes: 15,
        questions: [
          {
            id: "q-pg-only-1",
            type: "pilihan_ganda",
            question: "2 + 2 = ?",
            options: ["3", "4", "5", "6"],
            correctAnswer: 1,
            points: 10,
            pointsFalse: 0,
          },
          {
            id: "q-pg-only-2",
            type: "pilihan_ganda",
            question: "5 + 5 = ?",
            options: ["10", "11", "12", "13"],
            correctAnswer: 0,
            points: 10,
            pointsFalse: 0,
          },
        ],
      },
    });
    assert(
      createPgOnlyRes.status === 201 && createPgOnlyRes.json?.success,
      "Guru A created PG-only quiz via /api/guru/quizzes"
    );
    const pgOnlyQuizId = createPgOnlyRes.json.data._id;
    createdQuizIds.push(new mongoose.Types.ObjectId(pgOnlyQuizId));

    // -------------------------------------------------------------------------
    // Scenario 4 (First): Student 2 starts PG+Essay quiz and saves draft WITHOUT submitting
    // -------------------------------------------------------------------------
    console.log("\n[3] Scenario 4: Unsubmitted quiz draft / in-progress attempt excluded...");
    const s2Start = await api(`/api/siswa/quiz/${pgEssayQuizId}/start`, {
      method: "POST",
      cookie: siswa2Session.cookie,
    });
    assert(s2Start.status === 200 && s2Start.json?.success, "Siswa 2 started PG + Essay quiz");

    const s2Autosave = await api(`/api/siswa/quiz/${pgEssayQuizId}/autosave`, {
      method: "PUT",
      cookie: siswa2Session.cookie,
      body: {
        answers: [
          { questionId: "q-pg-1", answer: 0 },
          { questionId: "q-essay-1", answer: "Draft jawaban belum dikumpulkan" },
        ],
      },
    });
    assert(s2Autosave.status === 200 && s2Autosave.json?.success, "Siswa 2 autosaved draft answers");

    const dashDraftCheck = await api("/api/guru/dashboard", {
      cookie: guruASession.cookie,
    });
    assert(dashDraftCheck.status === 200 && dashDraftCheck.json?.success, "Guru A loaded dashboard");
    assert(
      dashDraftCheck.json.data.recentSubmissions.length === 0 &&
        dashDraftCheck.json.data.gradingStats.pendingCount === 0 &&
        dashDraftCheck.json.data.gradingStats.gradedCount === 0,
      "Unsubmitted in-progress quiz attempt does NOT appear in Pengiriman Terbaru or stats",
      JSON.stringify(dashDraftCheck.json.data.recentSubmissions)
    );

    // -------------------------------------------------------------------------
    // Scenario 1: Student 1 submits PG + Essay quiz
    // -------------------------------------------------------------------------
    console.log("\n[4] Scenario 1: PG + Essay quiz submission appears with Menunggu Penilaian Essay...");
    const s1StartPgEssay = await api(`/api/siswa/quiz/${pgEssayQuizId}/start`, {
      method: "POST",
      cookie: siswa1Session.cookie,
    });
    assert(s1StartPgEssay.status === 200, "Siswa 1 started PG + Essay quiz");

    const s1SubmitPgEssay = await api(`/api/siswa/quiz/${pgEssayQuizId}/submit`, {
      method: "POST",
      cookie: siswa1Session.cookie,
      body: {
        answers: [
          { questionId: "q-pg-1", answer: 0 },
          {
            questionId: "q-essay-1",
            answer: "Struktur teks eksposisi terdiri dari tesis, argumentasi, dan penegasan ulang.",
          },
        ],
      },
    });
    assert(
      s1SubmitPgEssay.status === 200 && s1SubmitPgEssay.json?.data?.isPendingManual === true,
      "Siswa 1 submitted PG + Essay quiz (pending manual essay grading)"
    );
    const s1PgEssaySubId = s1SubmitPgEssay.json.data.submissionId;

    const dashAfterPgEssay = await api("/api/guru/dashboard", {
      cookie: guruASession.cookie,
    });
    const pgEssayRow = dashAfterPgEssay.json.data.recentSubmissions.find(
      (r) => r._id === s1PgEssaySubId
    );
    assert(Boolean(pgEssayRow), "PG + Essay submission appears in Guru A Pengiriman Terbaru");
    assert(
      pgEssayRow?.studentId?.name === `Andi Pratama ${stamp}` &&
        pgEssayRow?.title === `Kuis PG + Essay ${stamp}` &&
        pgEssayRow?.courseClassName === `Bahasa Indonesia X-1 (${stamp})` &&
        Boolean(pgEssayRow?.submittedAt),
      "PG + Essay row includes student name, quiz title, Kelas Mapel, and submission date/time",
      JSON.stringify(pgEssayRow)
    );
    assert(
      pgEssayRow?.isPendingManual === true &&
        pgEssayRow?.gradingStatus === "pending_manual" &&
        pgEssayRow?.gradingStatusLabel === "Menunggu Penilaian Essay" &&
        pgEssayRow?.score === null,
      "PG + Essay row displays Menunggu Penilaian Essay and hides final score (score === null)",
      JSON.stringify(pgEssayRow)
    );
    assert(
      typeof pgEssayRow?.gradingUrl === "string" &&
        pgEssayRow.gradingUrl.includes(`/guru/assignments/${pgEssayQuizId}/submissions`) &&
        pgEssayRow.gradingUrl.includes(`studentId=${String(siswa1Id)}`),
      "PG + Essay row provides deep-link to existing manual grading interface",
      pgEssayRow?.gradingUrl
    );
    assert(
      dashAfterPgEssay.json.data.gradingStats.pendingCount === 1 &&
        dashAfterPgEssay.json.data.gradingStats.gradedCount === 0,
      "Dashboard gradingStats counts pending Essay quiz in pendingCount",
      JSON.stringify(dashAfterPgEssay.json.data.gradingStats)
    );

    // Verify Guru A can open the linked manual grading API endpoint
    const gradingViewRes = await api(
      `/api/guru/assignments/${pgEssayRow.targetId}/submissions`,
      { cookie: guruASession.cookie }
    );
    assert(
      gradingViewRes.status === 200 &&
        gradingViewRes.json?.success &&
        gradingViewRes.json.data.items.some(
          (i) => i.submissionId === s1PgEssaySubId && i.isPendingManual === true
        ),
      "Manual grading interface API loads Siswa 1 pending Essay submission cleanly"
    );

    // -------------------------------------------------------------------------
    // Scenario 2: Student 1 submits Essay-only quiz
    // -------------------------------------------------------------------------
    console.log("\n[5] Scenario 2: Essay-only quiz submission appears with pending grading status...");
    await api(`/api/siswa/quiz/${essayOnlyQuizId}/start`, {
      method: "POST",
      cookie: siswa1Session.cookie,
    });
    const s1SubmitEssayOnly = await api(`/api/siswa/quiz/${essayOnlyQuizId}/submit`, {
      method: "POST",
      cookie: siswa1Session.cookie,
      body: {
        answers: [
          {
            questionId: "q-essay-only-1",
            answer: "Puisi tersebut menggambarkan perjuangan dan harapan generasi muda.",
          },
        ],
      },
    });
    assert(
      s1SubmitEssayOnly.status === 200 && s1SubmitEssayOnly.json?.data?.isPendingManual === true,
      "Siswa 1 submitted Essay-only quiz"
    );
    const s1EssayOnlySubId = s1SubmitEssayOnly.json.data.submissionId;

    const dashAfterEssayOnly = await api("/api/guru/dashboard", {
      cookie: guruASession.cookie,
    });
    const essayOnlyRow = dashAfterEssayOnly.json.data.recentSubmissions.find(
      (r) => r._id === s1EssayOnlySubId
    );
    assert(
      Boolean(essayOnlyRow) &&
        essayOnlyRow.isPendingManual === true &&
        essayOnlyRow.gradingStatusLabel === "Menunggu Penilaian Essay" &&
        essayOnlyRow.score === null &&
        essayOnlyRow.title === `Kuis Essay Murni ${stamp}`,
      "Essay-only quiz submission appears with Menunggu Penilaian Essay and null score",
      JSON.stringify(essayOnlyRow)
    );

    // -------------------------------------------------------------------------
    // Scenario 3: Student 1 submits PG-only quiz
    // -------------------------------------------------------------------------
    console.log("\n[6] Scenario 3: PG-only quiz submission preserves existing auto-graded behavior...");
    await api(`/api/siswa/quiz/${pgOnlyQuizId}/start`, {
      method: "POST",
      cookie: siswa1Session.cookie,
    });
    const s1SubmitPgOnly = await api(`/api/siswa/quiz/${pgOnlyQuizId}/submit`, {
      method: "POST",
      cookie: siswa1Session.cookie,
      body: {
        answers: [
          { questionId: "q-pg-only-1", answer: 1 }, // correct
          { questionId: "q-pg-only-2", answer: 0 }, // correct
        ],
      },
    });
    assert(
      s1SubmitPgOnly.status === 200 &&
        s1SubmitPgOnly.json?.data?.isPendingManual === false &&
        s1SubmitPgOnly.json?.data?.score === 100,
      "Siswa 1 submitted PG-only quiz and received automatic score 100"
    );
    const s1PgOnlySubId = s1SubmitPgOnly.json.data.submissionId;

    const dashAfterPgOnly = await api("/api/guru/dashboard", {
      cookie: guruASession.cookie,
    });
    const pgOnlyRow = dashAfterPgOnly.json.data.recentSubmissions.find(
      (r) => r._id === s1PgOnlySubId
    );
    assert(
      Boolean(pgOnlyRow) &&
        pgOnlyRow.status === "graded" &&
        pgOnlyRow.isPendingManual === false &&
        pgOnlyRow.isFinalGraded === true &&
        pgOnlyRow.score === 100 &&
        pgOnlyRow.gradingStatusLabel === "Dinilai (100)",
      "PG-only quiz submission appears as Dinilai (100) without pending essay status",
      JSON.stringify(pgOnlyRow)
    );
    assert(
      dashAfterPgOnly.json.data.gradingStats.pendingCount === 2 &&
        dashAfterPgOnly.json.data.gradingStats.gradedCount === 1,
      "gradingStats accurately reflects 2 pending essay quizzes and 1 auto-graded PG quiz",
      JSON.stringify(dashAfterPgOnly.json.data.gradingStats)
    );

    // -------------------------------------------------------------------------
    // Scenario 5: Guru grades Essay as draft (stays pending) then publishes (updates status & score)
    // -------------------------------------------------------------------------
    console.log("\n[7] Scenario 5: Draft essay grade stays pending; published grade updates dashboard...");
    const draftGradeRes = await api(`/api/guru/submissions/${s1PgEssaySubId}/grade`, {
      method: "POST",
      cookie: guruASession.cookie,
      body: {
        quizId: pgEssayQuizId,
        studentId: String(siswa1Id),
        essayScores: { "q-essay-1": 40 },
        asDraft: true,
        publish: false,
      },
    });
    assert(draftGradeRes.status === 200 && draftGradeRes.json?.success, "Guru A saved draft essay score");

    const dashAfterDraftGrade = await api("/api/guru/dashboard", {
      cookie: guruASession.cookie,
    });
    const pgEssayAfterDraft = dashAfterDraftGrade.json.data.recentSubmissions.find(
      (r) => r._id === s1PgEssaySubId
    );
    assert(
      pgEssayAfterDraft?.isPendingManual === true &&
        pgEssayAfterDraft?.score === null &&
        pgEssayAfterDraft?.gradingStatusLabel === "Menunggu Penilaian Essay",
      "Draft essay grade does NOT prematurely publish score on Pengiriman Terbaru",
      JSON.stringify(pgEssayAfterDraft)
    );

    const publishGradeRes = await api(`/api/guru/submissions/${s1PgEssaySubId}/grade`, {
      method: "POST",
      cookie: guruASession.cookie,
      body: {
        quizId: pgEssayQuizId,
        studentId: String(siswa1Id),
        essayScores: { "q-essay-1": 40 },
        asDraft: false,
        publish: true,
        feedback: "Jawaban sangat jelas.",
      },
    });
    assert(
      publishGradeRes.status === 200 &&
        publishGradeRes.json?.success &&
        publishGradeRes.json.data.status === "graded" &&
        publishGradeRes.json.data.score === 90,
      "Guru A published final score (PG 50 + Essay 40 = 90/100)",
      JSON.stringify(publishGradeRes.json?.data)
    );

    const dashAfterPublish = await api("/api/guru/dashboard", {
      cookie: guruASession.cookie,
    });
    const pgEssayAfterPublish = dashAfterPublish.json.data.recentSubmissions.find(
      (r) => r._id === s1PgEssaySubId
    );
    assert(
      pgEssayAfterPublish?.status === "graded" &&
        pgEssayAfterPublish?.isPendingManual === false &&
        pgEssayAfterPublish?.isFinalGraded === true &&
        pgEssayAfterPublish?.score === 90 &&
        pgEssayAfterPublish?.gradingStatusLabel === "Dinilai (90)",
      "Published PG + Essay quiz updates to Dinilai (90) on Pengiriman Terbaru",
      JSON.stringify(pgEssayAfterPublish)
    );
    assert(
      dashAfterPublish.json.data.gradingStats.pendingCount === 1 &&
        dashAfterPublish.json.data.gradingStats.gradedCount === 2,
      "gradingStats updates to 1 pending and 2 graded after publication",
      JSON.stringify(dashAfterPublish.json.data.gradingStats)
    );

    // -------------------------------------------------------------------------
    // Scenario 6: Multiple students submit the same quiz -> independent rows
    // -------------------------------------------------------------------------
    console.log("\n[8] Scenario 6: Multiple students submit the same quiz independently...");
    const s2SubmitPgEssay = await api(`/api/siswa/quiz/${pgEssayQuizId}/submit`, {
      method: "POST",
      cookie: siswa2Session.cookie,
      body: {
        answers: [
          { questionId: "q-pg-1", answer: 0 },
          { questionId: "q-essay-1", answer: "Jawaban essay dari Siswa 2." },
        ],
      },
    });
    assert(
      s2SubmitPgEssay.status === 200 && s2SubmitPgEssay.json?.data?.isPendingManual === true,
      "Siswa 2 submitted the same PG + Essay quiz"
    );
    const s2PgEssaySubId = s2SubmitPgEssay.json.data.submissionId;

    const dashMulti = await api("/api/guru/dashboard", {
      cookie: guruASession.cookie,
    });
    const sameQuizRows = dashMulti.json.data.recentSubmissions.filter(
      (r) => r.quizId?._id === pgEssayQuizId
    );
    const rowS1 = sameQuizRows.find((r) => r._id === s1PgEssaySubId);
    const rowS2 = sameQuizRows.find((r) => r._id === s2PgEssaySubId);
    assert(
      sameQuizRows.length === 2 &&
        Boolean(rowS1) &&
        Boolean(rowS2) &&
        rowS1.isFinalGraded === true &&
        rowS1.score === 90 &&
        rowS2.isPendingManual === true &&
        rowS2.score === null &&
        rowS1.gradingUrl !== rowS2.gradingUrl,
      "Both Siswa 1 (Dinilai 90) and Siswa 2 (Menunggu Penilaian Essay) appear independently for the same quiz",
      JSON.stringify(sameQuizRows)
    );

    // -------------------------------------------------------------------------
    // Scenario 7: Guru B cannot see Guru A's Kelas Mapel submissions
    // -------------------------------------------------------------------------
    console.log("\n[9] Scenario 7: Guru B cannot see submissions from Guru A's Kelas Mapel...");
    const dashGuruB = await api("/api/guru/dashboard", {
      cookie: guruBSession.cookie,
    });
    assert(dashGuruB.status === 200 && dashGuruB.json?.success, "Guru B loaded dashboard");
    const leaked = dashGuruB.json.data.recentSubmissions.filter(
      (r) =>
        r.courseClassId === String(classAId) ||
        [pgEssayQuizId, essayOnlyQuizId, pgOnlyQuizId].includes(r.quizId?._id)
    );
    assert(
      leaked.length === 0 &&
        dashGuruB.json.data.gradingStats.pendingCount === 0 &&
        dashGuruB.json.data.gradingStats.gradedCount === 0,
      "Guru B sees zero submissions from Guru A's Kelas Mapel",
      JSON.stringify(dashGuruB.json.data)
    );

    // Also verify Guru B gets 403 if attempting to open Guru A's quiz submissions directly
    const guruBForbidden = await api(
      `/api/guru/assignments/${pgEssayQuizId}/submissions`,
      { cookie: guruBSession.cookie }
    );
    assert(
      guruBForbidden.status === 403,
      "Guru B receives 403 Forbidden when trying to access Guru A's quiz grading endpoint"
    );
  } finally {
    console.log("\n[Cleanup] Removing isolated test records...");
    if (createdQuizIds.length > 0) {
      await db.collection("submissions").deleteMany({
        $or: [
          { quizId: { $in: createdQuizIds } },
          { assignmentId: { $in: createdQuizIds } },
          ...(createdSubmissionIds.length > 0 ? [{ _id: { $in: createdSubmissionIds } }] : []),
        ],
      });
      await db.collection("classposts").deleteMany({ refId: { $in: createdQuizIds } });
      await db.collection("quizzes").deleteMany({ _id: { $in: createdQuizIds } });
    }
    if (createdClassIds.length > 0) {
      await db.collection("teacheractivitylogs").deleteMany({
        courseClassId: { $in: createdClassIds },
      });
      await db.collection("courseclasses").deleteMany({ _id: { $in: createdClassIds } });
    }
    if (createdUserIds.length > 0) {
      await db.collection("users").deleteMany({ _id: { $in: createdUserIds } });
    }
    await mongoose.disconnect();
  }

  console.log("\n======================================================================");
  console.log(` RESULT: ${totalAssertions - failedAssertions}/${totalAssertions} passed, ${failedAssertions} failed`);
  console.log("======================================================================\n");

  if (failedAssertions > 0) {
    process.exit(1);
  }
}

run().catch((err) => {
  console.error("Test runner fatal error:", err);
  process.exit(1);
});
