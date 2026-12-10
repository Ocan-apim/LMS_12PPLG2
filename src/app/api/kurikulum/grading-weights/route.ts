import { NextRequest, NextResponse } from "next/server";
import { connectDB } from "@/lib/mongodb";
import { requireRole } from "@/lib/session";
import { SchoolSetting } from "@/models";
import type { ISchoolSetting } from "@/models/SchoolSetting";
import {
  DEFAULT_GRADING_WEIGHTS,
  validateGradingWeights,
} from "@/lib/grading-weights";

export async function GET() {
  const { session, error } = await requireRole([
    "kurikulum",
    "guru",
    "admin",
    "kepsek",
  ]);
  if (error || !session) return error;

  try {
    await connectDB();
    const setting = await SchoolSetting.findOne()
      .select("gradingWeights updatedAt")
      .lean<ISchoolSetting | null>();

    const weights = setting?.gradingWeights
      ? {
          quizWeight:
            typeof setting.gradingWeights.quizWeight === "number"
              ? setting.gradingWeights.quizWeight
              : DEFAULT_GRADING_WEIGHTS.quizWeight,
          assignmentWeight:
            typeof setting.gradingWeights.assignmentWeight === "number"
              ? setting.gradingWeights.assignmentWeight
              : DEFAULT_GRADING_WEIGHTS.assignmentWeight,
          updatedAt: setting.gradingWeights.updatedAt || setting.updatedAt || null,
        }
      : {
          ...DEFAULT_GRADING_WEIGHTS,
          updatedAt: null,
        };

    return NextResponse.json({
      success: true,
      data: weights,
    });
  } catch (err: unknown) {
    const message =
      err instanceof Error ? err.message : "Gagal memuat pengaturan bobot nilai";
    return NextResponse.json({ success: false, message }, { status: 500 });
  }
}

export async function PUT(req: NextRequest) {
  const { session, error } = await requireRole("kurikulum");
  if (error || !session) return error;

  try {
    const body = await req.json().catch(() => ({}));
    const validation = validateGradingWeights({
      quizWeight: body?.quizWeight,
      assignmentWeight: body?.assignmentWeight,
    });

    if (!validation.valid) {
      return NextResponse.json(
        {
          success: false,
          message: validation.message || "Pengaturan bobot nilai tidak valid.",
        },
        { status: 400 }
      );
    }

    await connectDB();
    const now = new Date();
    const updated = await SchoolSetting.findOneAndUpdate(
      {},
      {
        $set: {
          gradingWeights: {
            quizWeight: validation.quizWeight!,
            assignmentWeight: validation.assignmentWeight!,
            updatedAt: now,
            updatedBy: session.id,
          },
        },
      },
      { upsert: true, new: true }
    )
      .select("gradingWeights")
      .lean<ISchoolSetting | null>();

    return NextResponse.json({
      success: true,
      message: "Pengaturan bobot nilai berhasil disimpan.",
      data: {
        quizWeight:
          updated?.gradingWeights?.quizWeight ?? validation.quizWeight!,
        assignmentWeight:
          updated?.gradingWeights?.assignmentWeight ??
          validation.assignmentWeight!,
        updatedAt: updated?.gradingWeights?.updatedAt ?? now,
      },
    });
  } catch (err: unknown) {
    const message =
      err instanceof Error
        ? err.message
        : "Gagal menyimpan pengaturan bobot nilai";
    return NextResponse.json({ success: false, message }, { status: 500 });
  }
}
