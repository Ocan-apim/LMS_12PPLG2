import {
  MediaAsset,
  Notification,
  SupportMessage,
  SupportTicket,
} from "@/models";
import { isMediaReferencedInDatabase } from "@/lib/media-lifecycle";
import { deleteStoredFile } from "@/lib/storage";
import {
  SEVEN_DAYS_MS,
  getSupportCleanupCutoff,
  isSupportTicketEligibleForDeletion,
} from "@/lib/support-cleanup-pure";

export {
  SEVEN_DAYS_MS,
  getSupportCleanupCutoff,
  isSupportTicketEligibleForDeletion,
};

export interface SupportCleanupResult {
  checkedCount: number;
  deletedTicketIds: string[];
  deletedMessageCount: number;
  deletedAssetCount: number;
  skippedCount: number;
  failedTickets: Array<{ ticketId: string; reason: string }>;
  cutoffIso: string;
}

/**
 * Permanently deletes all RESOLVED support tickets whose `completedAt` is
 * >= 7 days old, along with their SupportMessages, Notifications, and any
 * exclusively-owned uploaded MediaAssets (Cloudinary/local/Supabase).
 */
export async function cleanupExpiredSupportTickets(options?: {
  now?: Date;
}): Promise<SupportCleanupResult> {
  const now = options?.now ?? new Date();
  const cutoff = getSupportCleanupCutoff(now);

  const candidates = await SupportTicket.find({
    status: "RESOLVED",
    completedAt: { $ne: null, $lte: cutoff },
  })
    .select("_id status completedAt")
    .lean();

  const result: SupportCleanupResult = {
    checkedCount: candidates.length,
    deletedTicketIds: [],
    deletedMessageCount: 0,
    deletedAssetCount: 0,
    skippedCount: 0,
    failedTickets: [],
    cutoffIso: cutoff.toISOString(),
  };

  for (const candidate of candidates) {
    const ticketId = String(candidate._id);
    try {
      // 1. Re-verify current status and completedAt before touching assets
      const verified = await SupportTicket.findOne({
        _id: candidate._id,
        status: "RESOLVED",
        completedAt: { $ne: null, $lte: cutoff },
      })
        .select("_id")
        .lean();

      if (!verified) {
        result.skippedCount += 1;
        continue;
      }

      // 2. Collect any MediaAssets associated with this ticket
      const ticketAssets = await MediaAsset.find({
        entityId: ticketId,
      }).lean();

      const assetIdsToDelete: unknown[] = [];
      let fileDeletionFailed = false;

      for (const asset of ticketAssets) {
        const referencedElsewhere = await isMediaReferencedInDatabase({
          url: asset.secureUrl,
          publicId: asset.publicId,
        });

        if (referencedElsewhere) {
          // Shared asset: preserve external file and MediaAsset record
          continue;
        }

        // Verify no other SupportMessage outside this ticket references the URL
        const otherSupportRef = await SupportMessage.findOne({
          ticketId: { $ne: candidate._id },
          message: { $regex: asset.publicId.replace(/[.*+?^${}()|[\]\\]/g, "\\$&") },
        })
          .select("_id")
          .lean();

        if (otherSupportRef) {
          continue;
        }

        const deleted = await deleteStoredFile(asset.secureUrl);
        if (!deleted) {
          fileDeletionFailed = true;
          break;
        }
        assetIdsToDelete.push(asset._id);
      }

      if (fileDeletionFailed) {
        // Abort deleting this ticket so the next scheduled run retries file cleanup
        console.error(
          `[support-cleanup] External file deletion failed for ticket ${ticketId}; will retry on next run.`
        );
        result.failedTickets.push({
          ticketId,
          reason: "External file deletion failed; deferred for retry.",
        });
        continue;
      }

      if (assetIdsToDelete.length > 0) {
        const assetDel = await MediaAsset.deleteMany({
          _id: { $in: assetIdsToDelete },
        });
        result.deletedAssetCount += assetDel.deletedCount || 0;
      }

      // 3. Atomic guarded ticket deletion (prevents race condition if reopened)
      const deletedTicket = await SupportTicket.findOneAndDelete({
        _id: candidate._id,
        status: "RESOLVED",
        completedAt: { $ne: null, $lte: cutoff },
      });

      if (!deletedTicket) {
        result.skippedCount += 1;
        continue;
      }

      // 4. Permanently delete all conversation messages and ticket notifications
      const [msgRes] = await Promise.all([
        SupportMessage.deleteMany({ ticketId: candidate._id }),
        Notification.deleteMany({ relatedEntityId: candidate._id }),
      ]);

      result.deletedMessageCount += msgRes.deletedCount || 0;
      result.deletedTicketIds.push(ticketId);
    } catch (err: unknown) {
      const reason = err instanceof Error ? err.message : "Unknown cleanup error";
      console.error(`[support-cleanup] Error cleaning ticket ${ticketId}:`, err);
      result.failedTickets.push({ ticketId, reason });
    }
  }

  return result;
}
