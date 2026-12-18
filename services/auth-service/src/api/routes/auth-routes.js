import express from 'express';
import authController from '../controllers/auth-controller.js';
import authenticate from '../middlewares/authenticate.js';
import { authorizeRole } from '../middlewares/authorize.js';
import vendorController from '../controllers/vendor-controller.js';
import tenantController from '../controllers/tenant-controller.js';
import {
  validateRegister,
  validateLogin,
  validateRefreshToken,
  validatePasswordChange,
  validateProfileUpdate,
} from '../middlewares/validate.js';
const router = express.Router();
router.post('/register', validateRegister, authController.register);
router.post('/login', validateLogin, authController.login);
router.post('/refresh', validateRefreshToken, authController.refreshToken);
router.post('/logout', authenticate, authController.logout);
router.post('/logout-all', authenticate, authController.logoutAll);
router.get('/me', authenticate, authController.getCurrentUser);

router.put('/profile', authenticate, validateProfileUpdate, authController.updateProfile);

router.post(
  '/change-password',
  authenticate,
  validatePasswordChange,
  authController.changePassword,
);

// Vendor onboarding (Phase 3 multi-vendor foundation)
router.post('/vendors/apply', authenticate, vendorController.apply);
router.get('/vendors/me', authenticate, vendorController.getMine);
router.get(
  '/vendors',
  authenticate,
  authorizeRole(['admin', 'super_admin']),
  vendorController.list,
);
router.post(
  '/vendors/:vendorId/approve',
  authenticate,
  authorizeRole(['admin', 'super_admin']),
  vendorController.approve,
);
router.post(
  '/vendors/:vendorId/reject',
  authenticate,
  authorizeRole(['admin', 'super_admin']),
  vendorController.reject,
);
router.post(
  '/vendors/:vendorId/suspend',
  authenticate,
  authorizeRole(['admin', 'super_admin']),
  vendorController.suspend,
);

// Tenants (ADR 0002 multi-tenancy): platform super_admin manages,
// public resolve by slug for gateway/storefront bootstrap.
router.post('/tenants', authenticate, authorizeRole(['super_admin']), tenantController.create);
router.get('/tenants', authenticate, authorizeRole(['super_admin']), tenantController.list);
router.get('/tenants/resolve/:slug', tenantController.resolve);
router.post(
  '/tenants/:tenantId/status',
  authenticate,
  authorizeRole(['super_admin']),
  tenantController.setStatus,
);
export default router;
