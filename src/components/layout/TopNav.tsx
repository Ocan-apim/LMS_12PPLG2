"use client";

import { useState, useEffect } from "react";
import Link from "next/link";
import { Bell, Menu } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { ThemeToggle } from "@/components/theme/ThemeToggle";
import type { Role } from "@/types";
import { getOptimizedAvatarUrl } from "@/lib/cloudinary-url";

type TopNavProps = {
  userName: string;
  roleLabel: string;
  role?: Role;
  onMenuClick?: () => void;
};

export function TopNav({ userName, roleLabel, role, onMenuClick }: TopNavProps) {
  const [unreadCount, setUnreadCount] = useState<number>(0);
  const [photoUrl, setPhotoUrl] = useState<string | null>(null);
  const [studentRombel, setStudentRombel] = useState<string | null>(null);

  // Sync notification unread count and profile avatar for student
  useEffect(() => {
    if (role === "siswa") {
      fetch("/api/siswa/notifications")
        .then((res) => res.json())
        .then((json) => {
          if (json.success && json.data) {
            setUnreadCount(json.data.unreadCount || 0);
          }
        })
        .catch(() => {});

      fetch("/api/siswa/profile")
        .then((res) => res.json())
        .then((json) => {
          if (json.success && json.data?.user) {
            setPhotoUrl(json.data.user.photoUrl || null);
            setStudentRombel(json.data.user.classId?.name || null);
          }
        })
        .catch(() => {});
    }

    function handleNotificationUpdate(e: Event) {
      const customEvent = e as CustomEvent<{ unreadCount?: number }>;
      if (typeof customEvent.detail?.unreadCount === "number") {
        setUnreadCount(customEvent.detail.unreadCount);
      } else if (role === "siswa") {
        fetch("/api/siswa/notifications")
          .then((res) => res.json())
          .then((json) => {
            if (json.success && json.data) {
              setUnreadCount(json.data.unreadCount || 0);
            }
          })
          .catch(() => {});
      }
    }

    window.addEventListener("notifications-updated", handleNotificationUpdate);
    return () => {
      window.removeEventListener("notifications-updated", handleNotificationUpdate);
    };
  }, [role]);

  return (
    <header className="sticky top-0 z-20 flex h-[52px] items-center justify-between gap-3 border-b border-slate-200 bg-white/95 px-4 backdrop-blur md:px-6">
      <Button
        type="button"
        variant="icon"
        aria-label="Buka navigasi"
        onClick={onMenuClick}
        className="size-8 lg:hidden"
      >
        <Menu className="size-4" />
      </Button>

      <div className="ml-auto flex items-center gap-2.5">
        <ThemeToggle />
        {role === "siswa" ? (
          <Link
            href="/siswa/notifications"
            aria-label={`Notifikasi Siswa${unreadCount > 0 ? ` (${unreadCount} belum dibaca)` : ""}`}
            className="relative rounded-full p-1.5 text-slate-500 hover:bg-slate-100 hover:text-slate-800 transition"
          >
            <Bell className="size-4.5" />
            {unreadCount > 0 && (
              <span className="absolute top-1.5 right-1.5 size-1.5 rounded-full bg-red-500 ring-2 ring-white" />
            )}
          </Link>
        ) : (
          <button
            type="button"
            aria-label="Notifikasi"
            className="relative rounded-full p-1.5 text-slate-500 hover:bg-slate-100 hover:text-slate-800 transition"
          >
            <Bell className="size-4.5" />
            {unreadCount > 0 && (
              <span className="absolute top-1.5 right-1.5 size-1.5 rounded-full bg-red-500 ring-2 ring-white" />
            )}
          </button>
        )}

        {/* Profile Section linking to each role's standardized /<role>/profile page */}
        <Link
          href={
            role === "siswa"
              ? "/siswa/profile"
              : role === "guru"
                ? "/guru/profile"
                : role === "kurikulum"
                  ? "/kurikulum/profile"
                  : role === "kepsek"
                    ? "/kepsek/profile"
                    : "/admin/profile"
          }
          className="flex items-center gap-2.5 pl-2 border-l border-slate-200 hover:opacity-85 transition"
        >
          <div className="text-right hidden sm:block">
            <p className="text-xs font-bold text-slate-900 leading-tight">
              {userName || "Pengguna"}
            </p>
            <p className="text-[10px] text-slate-500 font-medium">
              {studentRombel ? `${roleLabel} • ${studentRombel}` : roleLabel || "Portal"}
            </p>
          </div>
          <div className="size-8 rounded-full bg-blue-100 border border-blue-200 overflow-hidden flex items-center justify-center text-xs font-bold text-blue-700">
            {photoUrl ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img
                src={getOptimizedAvatarUrl(photoUrl, 64)}
                alt={userName || "Profil"}
                className="size-full object-cover"
              />
            ) : userName ? (
              userName.charAt(0).toUpperCase()
            ) : (
              "U"
            )}
          </div>
        </Link>
      </div>
      <span className="sr-only">{roleLabel}</span>
    </header>
  );
}
