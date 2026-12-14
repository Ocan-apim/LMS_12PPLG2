import { NextResponse } from "next/server";
import { ensureClassHomeroomTeacherIndex } from "@/models";

export function isMongoDuplicateKeyError(err: unknown): boolean {
  if (!err || typeof err !== "object") return false;
  const e = err as { code?: number; codeName?: string; message?: string };
  return (
    e.code === 11000 ||
    e.codeName === "DuplicateKey" ||
    String(e.message || "").includes("E11000")
  );
}

export function isHomeroomUniqueIndexError(err: unknown): boolean {
  if (!isMongoDuplicateKeyError(err)) return false;
  const msg = err instanceof Error ? err.message : String((err as { message?: string })?.message || "");
  return (
    msg.includes("unique_active_homeroom_teacher") ||
    msg.includes("homeroomTeacherId")
  );
}

/**
 * Ensures the partial unique index `unique_active_homeroom_teacher` is ready
 * before any Wali Kelas write operation. Returns a `NextResponse` error if
 * initialization fails so the caller can abort immediately without mutating data.
 */
export async function ensureHomeroomIndexOrErrorResponse(
  ensureFn: () => Promise<void> = ensureClassHomeroomTeacherIndex
): Promise<NextResponse | null> {
  try {
    await ensureFn();
    return null;
  } catch (err) {
    console.error("ensureClassHomeroomTeacherIndex failed:", err);

    if (isMongoDuplicateKeyError(err)) {
      return NextResponse.json(
        {
          success: false,
          message:
            "Tidak dapat memverifikasi aturan keunikan Wali Kelas karena terdapat duplikasi Wali Kelas pada rombel aktif yang sudah ada di database.",
        },
        { status: 409 }
      );
    }

    return NextResponse.json(
      {
        success: false,
        message:
          "Gagal menginisialisasi indeks keunikan Wali Kelas di database. Operasi dibatalkan.",
      },
      { status: 500 }
    );
  }
}
