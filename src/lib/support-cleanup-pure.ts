export const SEVEN_DAYS_MS = 7 * 24 * 60 * 60 * 1000;

export function getSupportCleanupCutoff(now: Date = new Date()): Date {
  return new Date(now.getTime() - SEVEN_DAYS_MS);
}

/**
 * Pure eligibility check: a ticket is eligible for permanent deletion iff its
 * status is "RESOLVED" (SELESAI) and it has a valid `completedAt` timestamp
 * at least 7 days old (completedAt <= now - 7 days).
 * Legacy RESOLVED tickets missing `completedAt` are preserved safely.
 */
export function isSupportTicketEligibleForDeletion(
  ticket: {
    status?: string | null;
    completedAt?: Date | string | null;
  },
  now: Date = new Date()
): boolean {
  if (ticket.status !== "RESOLVED" || !ticket.completedAt) {
    return false;
  }
  const completedDate =
    ticket.completedAt instanceof Date
      ? ticket.completedAt
      : new Date(ticket.completedAt);
  if (Number.isNaN(completedDate.getTime())) {
    return false;
  }
  return completedDate.getTime() <= getSupportCleanupCutoff(now).getTime();
}
