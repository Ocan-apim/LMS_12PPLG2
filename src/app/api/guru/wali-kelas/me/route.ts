import { NextResponse } from "next/server";
import { requireWaliKelas } from "@/lib/wali-kelas";

export async function GET() {
  const { homeroomClass, error } = await requireWaliKelas();
  if (error) return error;

  return NextResponse.json({
    success: true,
    data: { eligible: true, homeroomClass },
  });
}
