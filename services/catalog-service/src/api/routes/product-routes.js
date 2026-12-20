import express from 'express';
import {
  requireAdmin,
  requireAdminOrVendor,
  optionalAuthenticate,
  authenticate,
} from '@ecommerce/common';
import productController from '../controllers/product-controller.js';
import reviewController from '../controllers/review-controller.js';
import { validateProduct, validatePagination } from '../middlewares/validate.js';
const router = express.Router();
// Public reads
router.get('/featured', optionalAuthenticate, productController.getFeatured);
router.get('/search', optionalAuthenticate, validatePagination, productController.search);
router.get('/', optionalAuthenticate, validatePagination, productController.getAll);
router.get('/slug/:slug', optionalAuthenticate, productController.getBySlug);
router.get('/:id', optionalAuthenticate, productController.getById);
router.get('/:id/reviews', optionalAuthenticate, reviewController.list.bind(reviewController));
router.post('/:id/reviews', authenticate(), reviewController.upsert.bind(reviewController));
// Mutations are admin-only (a service key alone is not sufficient)
router.post('/', requireAdminOrVendor, validateProduct, productController.create);
router.put('/:id', requireAdminOrVendor, productController.update);
router.delete('/:id', requireAdmin, productController.delete);
export default router;
