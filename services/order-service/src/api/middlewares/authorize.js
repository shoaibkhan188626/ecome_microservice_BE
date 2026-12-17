import { requireRoles, ADMIN_ROLES } from '@ecommerce/common';

export const authorizeRole = (allowedRoles) => requireRoles(...allowedRoles);
export const requireAdmin = requireRoles(...ADMIN_ROLES);
