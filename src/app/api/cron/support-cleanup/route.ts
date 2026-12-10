import { NextRequest, NextResponse } from "next/server";
import { connectDB } from "@/lib/mongodb";
import { cleanupExpiredSupportTickets } from "@/lib/support-cleanup";

function isAuthorizedCronRequest(req: NextRequest): boolean {
  const cronSecret = process.env.CRON_SECRET?.trim();
  if (!cronSecret) {
    return false;
  }
  const authHeader = req.headers.get("authorization") || "";
  return authHeader === `Bearer ${cronSecret}`;
}

async function handleCleanup(req: NextRequest) {
  if (!isAuthorizedCronRequest(req)) {
    return NextResponse.json(
      { success: false, message: "Unauthorized" },
      { status: 401 }
    );
  }

  try {
    await connectDB();
    const result = await cleanupExpiredSupportTickets();

    return NextResponse.json({
      success: true,
      message: `Pembersihan tiket selesai: ${result.deletedTicketIds.length} tiket dihapus permanen.`,
      data: result,
    });
  } catch (err: unknown) {
    const message =
      err instanceof Error ? err.message : "Gagal menjalankan pembersihan tiket";
    console.error("[cron/support-cleanup] Fatal error:", err);
    return NextResponse.json({ success: false, message }, { status: 500 });
  }
}

export async function GET(req: NextRequest) {
  return handleCleanup(req);
}

export async function POST(req: NextRequest) {
  return handleCleanup(req);
}
