import express from 'express';
import { requireAdmin, requireAdminOrVendor } from '@ecommerce/common';
import productController from '../controllers/product-controller.js';
import { validateProduct, validatePagination } from '../middlewares/validate.js';
const router = express.Router();
// Public reads
router.get('/featured', productController.getFeatured);
router.get('/search', validatePagination, productController.search);
router.get('/', validatePagination, productController.getAll);
router.get('/slug/:slug', productController.getBySlug);
router.get('/:id', productController.getById);
// Mutations are admin-only (a service key alone is not sufficient)
router.post('/', requireAdminOrVendor, validateProduct, productController.create);
router.put('/:id', requireAdminOrVendor, productController.update);
router.delete('/:id', requireAdmin, productController.delete);
export default router;
