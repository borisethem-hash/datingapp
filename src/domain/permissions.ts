export const ROLES = ["customer", "creator", "moderator", "admin"] as const;
export type Role = (typeof ROLES)[number];

export type Permission =
  | "profile:edit"
  | "favorite:manage"
  | "call:request"
  | "reservation:create"
  | "review:create"
  | "report:create"
  | "block:manage"
  | "creator:manage_own"
  | "creator:receive_calls"
  | "creator:view_earnings"
  | "moderation:reports"
  | "moderation:review_profiles"
  | "moderation:suspend"
  | "moderation:content"
  | "admin:users"
  | "admin:creators"
  | "admin:payments"
  | "admin:refunds"
  | "admin:payouts"
  | "admin:settings"
  | "admin:categories"
  | "admin:audit"
  | "admin:analytics"
  | "admin:export";

const CUSTOMER: Permission[] = [
  "profile:edit",
  "favorite:manage",
  "call:request",
  "reservation:create",
  "review:create",
  "report:create",
  "block:manage",
];

const CREATOR: Permission[] = ["creator:manage_own", "creator:receive_calls", "creator:view_earnings"];

const MODERATOR: Permission[] = [
  "moderation:reports",
  "moderation:review_profiles",
  "moderation:suspend",
  "moderation:content",
];

const ADMIN: Permission[] = [
  ...MODERATOR,
  "admin:users",
  "admin:creators",
  "admin:payments",
  "admin:refunds",
  "admin:payouts",
  "admin:settings",
  "admin:categories",
  "admin:audit",
  "admin:analytics",
  "admin:export",
];

export const ROLE_PERMISSIONS: Record<Role, readonly Permission[]> = {
  customer: CUSTOMER,
  creator: [...CUSTOMER, ...CREATOR],
  moderator: [...CUSTOMER, ...MODERATOR],
  admin: [...CUSTOMER, ...ADMIN],
};

export type AccountStatus = "active" | "suspended" | "banned" | "deleted";

export function hasPermission(roles: readonly Role[], permission: Permission, status: AccountStatus = "active"): boolean {
  if (status === "banned" || status === "deleted") return false;
  if (status === "suspended") {
    // Suspended accounts may still view their data and contact support / block / report, but cannot transact.
    const allowed: Permission[] = ["report:create", "block:manage", "creator:view_earnings"];
    if (!allowed.includes(permission)) return false;
  }
  return roles.some((r) => ROLE_PERMISSIONS[r].includes(permission));
}

export function isStaff(roles: readonly Role[]): boolean {
  return roles.includes("admin") || roles.includes("moderator");
}
