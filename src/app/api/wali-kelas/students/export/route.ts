import { NextRequest, NextResponse } from "next/server";
import mongoose from "mongoose";
import { connectDB } from "@/lib/mongodb";
import { getActiveStudentIdsForRombel } from "@/lib/rombel-enrollment";
import { rejectForeignRombelParam, requireWaliKelas } from "@/lib/wali-kelas";
import {
  buildSafeExportFilename,
  buildStudentExportWorkbook,
} from "@/lib/wali-kelas-pure";
import { User } from "@/models";

export async function GET(req: NextRequest) {
  const { homeroomClass, error } = await requireWaliKelas();
  if (error || !homeroomClass) return error;

  const foreignParamError = rejectForeignRombelParam(req, homeroomClass);
  if (foreignParamError) return foreignParamError;

  try {
    await connectDB();

    const rombelObjectId = new mongoose.Types.ObjectId(homeroomClass.id);
    const activeStudentIds = await getActiveStudentIdsForRombel(rombelObjectId);

    const students =
      activeStudentIds.length > 0
        ? ((await User.find({
            _id: { $in: activeStudentIds },
            role: "siswa",
            isActive: true,
          })
            .select("_id name gender birthPlace birthDate address nisn nis")
            .sort({ name: 1 })
            .lean()) as unknown as Array<{
            _id: mongoose.Types.ObjectId;
            name?: string;
            gender?: string;
            birthPlace?: string;
            birthDate?: Date | string;
            address?: string;
            alamat?: string;
            nisn?: string;
            nis?: string;
          }>)
        : [];

    const buffer = buildStudentExportWorkbook(students);
    const filename = buildSafeExportFilename(homeroomClass.name);

    return new NextResponse(new Uint8Array(buffer), {
      status: 200,
      headers: {
        "Content-Type":
          "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        "Content-Disposition": `attachment; filename="${filename}"`,
        "Cache-Control": "no-store",
      },
    });
  } catch (err: unknown) {
    const message =
      err instanceof Error ? err.message : "Gagal mengekspor data siswa";
    return NextResponse.json({ success: false, message }, { status: 500 });
  }
}
