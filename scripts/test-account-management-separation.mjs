import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import {
  ADMIN_MANAGEMENT_ALLOWED_ROLES,
  USER_MANAGEMENT_ALLOWED_ROLES,
  isAdminManagementRole,
  isProtectedAdminRole,
  isUserManagementRole,
} from "../src/lib/account-management-guards.ts";
import { ROLE_NAV } from "../src/lib/navigation.ts";

test("1. Role guards strictly separate Manajemen Pengguna and Manajemen Admin and protect Admin", () => {
  assert.deepEqual([...USER_MANAGEMENT_ALLOWED_ROLES], ["guru", "siswa"]);
  assert.deepEqual([...ADMIN_MANAGEMENT_ALLOWED_ROLES], ["kurikulum", "kepsek"]);

  // Manajemen Pengguna allows only guru & siswa
  assert.equal(isUserManagementRole("guru"), true);
  assert.equal(isUserManagementRole("siswa"), true);
  assert.equal(isUserManagementRole("admin"), false);
  assert.equal(isUserManagementRole("kurikulum"), false);
  assert.equal(isUserManagementRole("kepsek"), false);
  assert.equal(isUserManagementRole(""), false);
  assert.equal(isUserManagementRole(null), false);

  // Manajemen Admin allows only kurikulum & kepsek
  assert.equal(isAdminManagementRole("kurikulum"), true);
  assert.equal(isAdminManagementRole("kepsek"), true);
  assert.equal(isAdminManagementRole("admin"), false);
  assert.equal(isAdminManagementRole("guru"), false);
  assert.equal(isAdminManagementRole("siswa"), false);
  assert.equal(isAdminManagementRole(""), false);
  assert.equal(isAdminManagementRole(null), false);

  // Admin role is always protected
  assert.equal(isProtectedAdminRole("admin"), true);
  assert.equal(isProtectedAdminRole("kurikulum"), false);
  assert.equal(isProtectedAdminRole("kepsek"), false);
  assert.equal(isProtectedAdminRole("guru"), false);
  assert.equal(isProtectedAdminRole("siswa"), false);
});

test("2. Admin sidebar navigation renames Manajemen Kurikulum to Manajemen Admin while preserving route", () => {
  const akunGroup = ROLE_NAV.admin.find((item) => item.href === "/admin/accounts");
  assert.ok(akunGroup && Array.isArray(akunGroup.children));

  const labels = akunGroup.children.map((c) => c.label);
  assert.ok(labels.includes("Manajemen Pengguna"));
  assert.ok(labels.includes("Manajemen Admin"));
  assert.ok(!labels.includes("Manajemen Kurikulum"));

  const adminMgmtLink = akunGroup.children.find(
    (c) => c.label === "Manajemen Admin"
  );
  assert.equal(adminMgmtLink?.href, "/admin/curriculum");
});

test("3. Backend API routes enforce requireRole('admin') and 403 role separation", () => {
  const root = process.cwd();
  const usersRoute = fs.readFileSync(
    path.join(root, "src/app/api/admin/users/route.ts"),
    "utf8"
  );
  const usersIdRoute = fs.readFileSync(
    path.join(root, "src/app/api/admin/users/[id]/route.ts"),
    "utf8"
  );
  const mgmtRoute = fs.readFileSync(
    path.join(root, "src/app/api/admin/management-accounts/route.ts"),
    "utf8"
  );
  const mgmtIdRoute = fs.readFileSync(
    path.join(root, "src/app/api/admin/management-accounts/[id]/route.ts"),
    "utf8"
  );

  for (const [name, src] of [
    ["users/route.ts", usersRoute],
    ["users/[id]/route.ts", usersIdRoute],
    ["management-accounts/route.ts", mgmtRoute],
    ["management-accounts/[id]/route.ts", mgmtIdRoute],
  ]) {
    assert.ok(
      src.includes('requireRole("admin")'),
      `${name} must enforce requireRole("admin")`
    );
    assert.ok(
      src.includes("status: 403"),
      `${name} must return 403 for forbidden role operations`
    );
  }

  assert.ok(usersRoute.includes("USER_MANAGEMENT_ALLOWED_ROLES"));
  assert.ok(usersIdRoute.includes("isProtectedAdminRole"));
  assert.ok(usersIdRoute.includes("isUserManagementRole"));

  assert.ok(mgmtRoute.includes("ADMIN_MANAGEMENT_ALLOWED_ROLES"));
  assert.ok(mgmtIdRoute.includes("isProtectedAdminRole"));
  assert.ok(mgmtIdRoute.includes("isAdminManagementRole"));
});
