import type { ReactNode } from "react";
import { redirect } from "next/navigation";
import { requiresAccountActivation } from "@/lib/auth";
import { requireSession } from "@/lib/session";
import { ROLE_DASHBOARD } from "@/lib/roles";
import { GURU_HOME } from "@/lib/navigation";
import { getActiveHomeroomClass } from "@/lib/wali-kelas";
import { RoleShell } from "@/components/layout/RoleShell";

// Always evaluate eligibility per request; never serve a cached workspace.
export const dynamic = "force-dynamic";

/**
 * Wali Kelas workspace layout. This is a workspace MODE of an existing Guru account,
 * not a separate role/session. Access is validated server-side on every request:
 * authenticated, activated Guru with an active Wali Kelas assignment.
 */
export default async function WaliKelasLayout({ children }: { children: ReactNode }) {
  const { session } = await requireSession({ allowUnactivated: true });
  if (!session) redirect("/login");
  if (session.role !== "guru") redirect(ROLE_DASHBOARD[session.role]);
  if (requiresAccountActivation(session)) redirect(GURU_HOME);

  const homeroomClass = await getActiveHomeroomClass(session.id);
  if (!homeroomClass) redirect(GURU_HOME);

  return (
    <RoleShell
      role="guru"
      user={session}
      workspace="wali-kelas"
      canSwitchWorkspace
    >
      {children}
    </RoleShell>
  );
}
