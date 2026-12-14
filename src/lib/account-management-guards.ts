export const USER_MANAGEMENT_ALLOWED_ROLES = ["guru", "siswa"] as const;
export type UserManagementRole = (typeof USER_MANAGEMENT_ALLOWED_ROLES)[number];

export const ADMIN_MANAGEMENT_ALLOWED_ROLES = [
  "kurikulum",
  "kepsek",
] as const;
export type AdminManagementRole =
  (typeof ADMIN_MANAGEMENT_ALLOWED_ROLES)[number];

export function isUserManagementRole(
  role?: string | null
): role is UserManagementRole {
  return role === "guru" || role === "siswa";
}

export function isAdminManagementRole(
  role?: string | null
): role is AdminManagementRole {
  return role === "kurikulum" || role === "kepsek";
}

export function isProtectedAdminRole(role?: string | null): boolean {
  return role === "admin";
}
