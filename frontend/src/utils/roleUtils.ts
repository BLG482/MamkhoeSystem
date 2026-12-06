export function normalizeRole(role?: string | null): string {
  if (!role) return "";
  return role.startsWith("ROLE_") ? role : `ROLE_${role}`;
}

export function isAdminRole(role?: string | null): boolean {
  return normalizeRole(role) === "ROLE_ADMIN";
}

export function isStoreAdminRole(role?: string | null): boolean {
  return normalizeRole(role) === "ROLE_STORE_ADMIN";
}

export function isEmployeeRole(role?: string | null): boolean {
  return normalizeRole(role) === "ROLE_EMPLOYEE";
}
