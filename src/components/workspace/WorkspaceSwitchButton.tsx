"use client";

import { ArrowLeftRight, GraduationCap } from "lucide-react";
import { GURU_HOME, WALI_KELAS_HOME, type Workspace } from "@/lib/navigation";
import { preloadGsap, useWorkspaceTransition } from "@/components/workspace/WorkspaceTransitionProvider";

type Props = {
  /** The workspace the user is currently in. */
  current: Workspace;
};

/**
 * Dedicated Guru <-> Wali Kelas mode switch. Lives in the sidebar's bottom section,
 * directly above Logout. Not an ordinary navigation link: it triggers the
 * circular workspace transition from this button's own center.
 */
export function WorkspaceSwitchButton({ current }: Props) {
  const { startWorkspaceSwitch, isSwitching } = useWorkspaceTransition();

  const toWali = current === "guru";
  const label = toWali ? "Mode Wali Kelas" : "Mode Guru";
  const description = toWali
    ? "Beralih ke ruang pengelolaan kelas"
    : "Kembali ke ruang mengajar";
  const href = toWali ? WALI_KELAS_HOME : GURU_HOME;
  const Icon = toWali ? GraduationCap : ArrowLeftRight;

  return (
    <button
      type="button"
      data-workspace-switch="true"
      disabled={isSwitching}
      aria-busy={isSwitching}
      aria-label={`${label}: ${description}`}
      onPointerEnter={() => void preloadGsap().catch(() => {})}
      onFocus={() => void preloadGsap().catch(() => {})}
      onClick={(e) => startWorkspaceSwitch({ button: e.currentTarget, href })}
      className="mb-1.5 flex min-h-12 w-full items-center gap-2.5 rounded-xl border border-white/30 bg-[#3B82F6] px-2.5 py-2 text-left text-white shadow-sm outline-none transition hover:bg-[#60A5FA] focus-visible:ring-2 focus-visible:ring-white disabled:cursor-not-allowed"
    >
      <span className="grid size-8 shrink-0 place-items-center rounded-lg bg-white text-[#2563EB]">
        <Icon className="size-4" />
      </span>
      <span className="min-w-0 flex-1">
        <span className="block truncate text-xs font-bold leading-4">{label}</span>
        <span className="block truncate text-[10px] font-medium leading-3.5 text-blue-100">
          {description}
        </span>
      </span>
    </button>
  );
}
