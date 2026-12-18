import express from 'express';
import {
  optionalAuthenticate,
  requireAdmin,
  requireAdminOrService,
  requireAdminOrVendor,
} from '@ecommerce/common';
import {
  validateInventory,
  validateReservation,
  validateAdjustment,
  validateCommit,
} from '../middlewares/validate.js';

/**
 * Authorization model:
 *  - POST /check            public availability (exact counts only for
 *                           admin/service callers; see controller)
 *  - reserve/release/commit internal order flow: service key or admin
 *  - everything else        admin user only (create, settings, adjust,
 *                           low-stock, movements, full inventory reads)
 */
const createInventoryRoutes = (inventoryController) => {
  const router = express.Router();

  router.get(
    '/low-stock',
    requireAdminOrVendor,
    inventoryController.getLowStock.bind(inventoryController),
  );

  router.post(
    '/check',
    optionalAuthenticate,
    inventoryController.checkAvailability.bind(inventoryController),
  );

  router.post(
    '/reserve',
    requireAdminOrService,
    validateReservation,
    inventoryController.reserveStock.bind(inventoryController),
  );

  router.post(
    '/release',
    requireAdminOrService,
    validateReservation,
    inventoryController.releaseReservation.bind(inventoryController),
  );

  router.post(
    '/commit',
    requireAdminOrService,
    validateCommit,
    inventoryController.commitReservation.bind(inventoryController),
  );

  router.post(
    '/adjust',
    requireAdminOrVendor,
    validateAdjustment,
    inventoryController.adjustStock.bind(inventoryController),
  );

  router.post(
    '/restock',
    requireAdminOrService,
    validateAdjustment,
    inventoryController.adjustStock.bind(inventoryController),
  );
  router.get(
    '/product/:productId',
    requireAdmin,
    inventoryController.getByProduct.bind(inventoryController),
  );

  router.get(
    '/:productId/movements',
    requireAdmin,
    inventoryController.getMovements.bind(inventoryController),
  );

  router.get('/:sku', requireAdminOrVendor, inventoryController.getBySKU.bind(inventoryController));

  router.put(
    '/:sku/settings',
    requireAdmin,
    inventoryController.updateSettings.bind(inventoryController),
  );

  router.post(
    '/',
    requireAdminOrVendor,
    validateInventory,
    inventoryController.create.bind(inventoryController),
  );

  return router;
};

export default createInventoryRoutes;
