/**
 * Central allow-list for tenant routes that are not part of sector navigation.
 * Notification history is safe for every tenant member because its table policies
 * scope reads and updates to auth.uid() and tenant membership.
 */
export function canAccessTenantRoute(
  segment: string,
  routeKind: string | undefined,
  requiredPermission: string | undefined,
  hasPermission: (permission: string) => boolean,
): boolean {
  if (segment === "notifications" || segment === "payment") return true;
  if (segment === "driver") return hasPermission("delivery.drive") || hasPermission("delivery.manage");
  if (segment === "school") return hasPermission("school.manage") || hasPermission("rec.grade");
  return Boolean(requiredPermission && hasPermission(requiredPermission));
}
