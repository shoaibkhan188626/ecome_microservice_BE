import { authenticate, requireRoles } from '@ecommerce/common';

/**
 * Shared JWT verification from @ecommerce/common. authorize(...roles)
 * keeps its previous contract (super_admin satisfies "admin").
 */
export const authenticateUser = authenticate();
export { authenticateUser as authenticate };
export const authorize = (...roles) => requireRoles(...roles);
