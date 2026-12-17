import express from 'express';
import { requireAdmin } from '@ecommerce/common';
import categoryController from '../controllers/category-controller.js';
import { validateCategory, validatePagination } from '../middlewares/validate.js';
const router = express.Router();
// Public reads
router.get('/tree', categoryController.getTree);
router.get('/roots', categoryController.getRoots);
router.get('/', validatePagination, categoryController.getAll);
router.get('/slug/:slug', categoryController.getBySlug);
router.get('/:id', categoryController.getById);
router.get('/:id/children', categoryController.getChildren);
router.get('/:id/breadcrumbs', categoryController.getBreadcrumbs);
// Mutations are admin-only (a service key alone is not sufficient)
router.post('/', requireAdmin, validateCategory, categoryController.create);
router.put('/:id', requireAdmin, validateCategory, categoryController.update);
router.delete('/:id', requireAdmin, categoryController.delete);
export default router;
