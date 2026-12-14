"use client";

import { useState, type ReactNode } from "react";
import { usePathname, useRouter } from "next/navigation";
import type { Role, SessionUser } from "@/types";
import { ROLE_LABELS } from "@/lib/roles";
import { AccountActivationModal } from "@/components/auth/AccountActivationModal";
import { Sidebar } from "@/components/layout/Sidebar";
import { TopNav } from "@/components/layout/TopNav";
import { ResponsiveTableLabels } from "@/components/layout/ResponsiveTableLabels";
import { QuizLockProvider, useQuizLock } from "@/components/quiz/QuizLockContext";
import { useWorkspaceReady } from "@/components/workspace/WorkspaceTransitionProvider";
import type { Workspace } from "@/lib/navigation";

function checkRequiresActivation(user?: SessionUser | null): boolean {
  if (!user || (user.role !== "guru" && user.role !== "kurikulum")) {
    return false;
  }
  return user.isActivated === false || user.mustChangePassword === true;
}

type RoleShellProps = {
  role: Role;
  user: SessionUser;
  requiresActivation?: boolean;
  /** Workspace context for Guru accounts (default: regular Guru workspace). */
  workspace?: Workspace;
  /** Server-verified: Guru has an active Wali Kelas assignment. */
  canSwitchWorkspace?: boolean;
  children: ReactNode;
};

export function RoleShell(props: RoleShellProps) {
  return (
    <QuizLockProvider>
      <RoleShellInner {...props} />
    </QuizLockProvider>
  );
}

function RoleShellInner({
  role,
  user,
  requiresActivation,
  workspace = "guru",
  canSwitchWorkspace = false,
  children,
}: RoleShellProps) {
  useWorkspaceReady(workspace);
  const pathname = usePathname();
  const router = useRouter();
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [activatedUser, setActivatedUser] = useState<SessionUser | null>(null);
  const { isQuizExamLocked } = useQuizLock();

  const currentUser =
    activatedUser && activatedUser.id === user.id ? activatedUser : user;
  const isPendingActivation =
    activatedUser && activatedUser.id === user.id
      ? false
      : (requiresActivation ?? checkRequiresActivation(user));

  const examFocusMode = role === "siswa" && isQuizExamLocked && !isPendingActivation;

  function handleActivated(updatedUser: SessionUser) {
    setActivatedUser(updatedUser);
    router.refresh();
  }

  return (
    <div className="flex min-h-screen bg-[var(--app-bg)] text-[var(--foreground)] transition-colors duration-200">
      {!examFocusMode && isPendingActivation && (
        <AccountActivationModal
          user={currentUser}
          onActivated={handleActivated}
        />
      )}

      {!examFocusMode && (
        <div
          className={`hidden lg:fixed lg:inset-y-0 lg:flex ${
            isPendingActivation
              ? "pointer-events-none select-none opacity-50 blur-[1px]"
              : ""
          }`}
          aria-hidden={isPendingActivation}
        >
          <Sidebar
            role={role}
            pathname={pathname}
            workspace={workspace}
            canSwitchWorkspace={canSwitchWorkspace && !isPendingActivation}
          />
        </div>
      )}

      {!examFocusMode && sidebarOpen && !isPendingActivation ? (
        <div className="fixed inset-0 z-40 lg:hidden">
          <button
            type="button"
            aria-label="Tutup navigasi"
            className="absolute inset-0 bg-slate-950/40"
            onClick={() => setSidebarOpen(false)}
          />
          <div className="relative h-full">
            <Sidebar
              role={role}
              pathname={pathname}
              workspace={workspace}
              canSwitchWorkspace={canSwitchWorkspace && !isPendingActivation}
              onNavigate={() => setSidebarOpen(false)}
            />
          </div>
        </div>
      ) : null}

      <div
        className={`flex min-w-0 flex-1 flex-col ${
          examFocusMode ? "" : "lg:pl-[220px]"
        }`}
      >
        {!examFocusMode && (
          <div
            className={
              isPendingActivation
                ? "pointer-events-none select-none opacity-50 blur-[1px]"
                : ""
            }
            aria-hidden={isPendingActivation}
          >
            <TopNav
              userName={currentUser.name}
              roleLabel={
                workspace === "wali-kelas"
                  ? `${ROLE_LABELS[role]} • Wali Kelas`
                  : ROLE_LABELS[role]
              }
              role={role}
              onMenuClick={() => {
                if (!isPendingActivation) setSidebarOpen(true);
              }}
            />
          </div>
        )}
        <main className="flex min-w-0 flex-1 flex-col justify-between overflow-y-auto p-4 md:p-6">
          <ResponsiveTableLabels />
          <div
            className={`mx-auto w-full ${
              examFocusMode ? "max-w-6xl" : "max-w-7xl"
            }`}
          >
            {isPendingActivation ? (
              <div className="rounded-2xl border border-slate-200 bg-white p-12 text-center text-sm text-slate-400">
                Menunggu penyelesaian aktivasi akun...
              </div>
            ) : (
              children
            )}
          </div>
          {!examFocusMode && (
            <footer className="mx-auto w-full max-w-7xl mt-12 pt-6 border-t border-slate-200/80 flex flex-col sm:flex-row items-center justify-between text-[11px] text-slate-400 gap-3 pb-6">
              <p>© 2026 Learnix LMS. All rights reserved.</p>
              <div className="flex items-center gap-6">
                <a href="#" className="hover:text-slate-600 transition">
                  Privacy Policy
                </a>
                <a href="#" className="hover:text-slate-600 transition">
                  Terms of Service
                </a>
                <a href="#" className="hover:text-slate-600 transition">
                  Contact Support
                </a>
              </div>
            </footer>
          )}
        </main>
      </div>
    </div>
  );
}
