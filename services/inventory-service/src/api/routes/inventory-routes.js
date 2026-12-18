import express from 'express';
import { optionalAuthenticate, requireAdmin, requireAdminOrService } from '@ecommerce/common';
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

  router.get('/low-stock', requireAdmin, inventoryController.getLowStock.bind(inventoryController));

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
    requireAdmin,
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

  router.get('/:sku', requireAdmin, inventoryController.getBySKU.bind(inventoryController));

  router.put(
    '/:sku/settings',
    requireAdmin,
    inventoryController.updateSettings.bind(inventoryController),
  );

  router.post(
    '/',
    requireAdmin,
    validateInventory,
    inventoryController.create.bind(inventoryController),
  );

  return router;
};

export default createInventoryRoutes;
