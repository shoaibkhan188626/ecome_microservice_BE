import Product from '../entities/product.js';
// import ProductVariant from "../entities/product-variants.js";
import Category from '../entities/category.js';
import { createLogger } from '@ecommerce/common';
import config from '../../config/index.js';

const logger = createLogger('catalog-service', config.logLevel, config.isProduction);

// Tenant scoping (ADR 0002): tenantId undefined = unscoped (platform
// admin/internal), null = default tenant, string = that tenant only.
function applyTenantScope(query, tenantId) {
  if (tenantId !== undefined) query.tenantId = tenantId;
  return query;
}

class ProductService {
  async create(data) {
    try {
      const {
        name,
        description,
        shortDescription,
        category,
        basePrice,
        salePrice,
        costPrice,
        sku,
        attributes,
        images,
        productType,
        stockQuantity,
        brand,
        tags,
        weight,
        dimensions,
        metaTitle,
        metaDescription,
        metaKeywords,
        vendor,
        tenantId,
      } = data;

      const categoryDoc = await Category.findById(category);
      if (!categoryDoc || !categoryDoc.isActive) {
        throw new Error('Invalid or inactive category');
      }

      const existingProduct = await Product.findOne({ sku, tenantId: tenantId ?? null });
      if (existingProduct) {
        throw new Error('SKU already exists');
      }

      const product = new Product({
        name,
        description,
        shortDescription,
        category,
        basePrice,
        salePrice,
        costPrice,
        sku,
        attributes: attributes || [],
        images: images || [],
        productType: productType || 'simple',
        stockQuantity: stockQuantity || 0,
        brand,
        tags: tags || [],
        weight,
        dimensions,
        metaTitle,
        metaDescription,
        metaKeywords: metaKeywords || [],
        status: 'draft',
        vendor: vendor || null,
        tenantId: tenantId ?? null,
      });

      await product.save();

      await Category.findByIdAndUpdate(category, { $inc: { productCount: 1 } });

      logger.info(`Product created: ${product.name} (${product._id})`);

      return product;
    } catch (error) {
      logger.error('Create product error:', error);
      throw error;
    }
  }

  async getById(productId, includeInactive = false, tenantId = undefined) {
    try {
      const query = applyTenantScope({ _id: productId }, tenantId);
      if (!includeInactive) {
        query.isActive = true;
        query.status = 'active';
      }

      const product = await Product.findOne(query)
        .populate('category', 'name slug path')
        .populate('relatedProducts', 'name slug basePrice salePrice images');

      if (!product) {
        throw new Error('Product not found');
      }

      product.incrementViewCount().catch((err) => logger.error('View count error:', err));

      return product;
    } catch (error) {
      logger.error('Get product error:', error);
      throw error;
    }
  }

  async getBySlug(slug, tenantId = null) {
    try {
      const product = await Product.findOne(
        applyTenantScope(
          {
            slug,
            isActive: true,
            status: 'active',
          },
          tenantId,
        ),
      )
        .populate('category', 'name slug path')
        .populate('relatedProducts', 'name slug basePrice salePrice images');

      if (!product) {
        throw new Error('Product not found');
      }

      product.incrementViewCount().catch((err) => logger.error('View count error:', err));

      return product;
    } catch (error) {
      logger.error('Get product by slug error:', error);
      throw error;
    }
  }

  async getByCategory(categoryId, options = {}) {
    try {
      const {
        page = 1,
        limit = 20,
        sort = 'createdAt',
        order = 'desc',
        minPrice,
        maxPrice,
        brand,
        attributes = {},
        tenantId = null,
      } = options;

      const query = applyTenantScope(
        {
          category: categoryId,
          isActive: true,
          status: 'active',
        },
        tenantId,
      );

      if (minPrice || maxPrice) {
        query.basePrice = {};
        if (minPrice) query.basePrice.$gte = parseFloat(minPrice);
        if (maxPrice) query.basePrice.$lte = parseFloat(maxPrice);
      }

      if (brand) {
        query.brand = brand;
      }

      Object.keys(attributes).forEach((attrName) => {
        query[`attributes.name`] = attrName;
        query[`attributes.value`] = attributes[attrName];
      });

      const skip = (page - 1) * limit;
      const sortObj = { [sort]: order === 'asc' ? 1 : -1 };

      const [products, total] = await Promise.all([
        Product.find(query).sort(sortObj).skip(skip).limit(limit).populate('category', 'name slug'),
        Product.countDocuments(query),
      ]);

      return {
        products,
        pagination: {
          page,
          limit,
          total,
          totalPages: Math.ceil(total / limit),
        },
      };
    } catch (error) {
      logger.error('Get products by category error:', error);
      throw error;
    }
  }

  async getFeatured(limit = 10, tenantId = null) {
    try {
      return await Product.findFeatured(limit, tenantId);
    } catch (error) {
      logger.error('Get featured products error:', error);
      throw error;
    }
  }

  async search(query, options = {}) {
    try {
      const { page = 1, limit = 20, category, minPrice, maxPrice, tenantId = null } = options;

      const searchQuery = applyTenantScope(
        {
          $text: { $search: query },
          isActive: true,
          status: 'active',
        },
        tenantId,
      );

      if (category) {
        searchQuery.category = category;
      }

      if (minPrice || maxPrice) {
        searchQuery.basePrice = {};
        if (minPrice) searchQuery.basePrice.$gte = parseFloat(minPrice);
        if (maxPrice) searchQuery.basePrice.$lte = parseFloat(maxPrice);
      }

      const skip = (page - 1) * limit;

      const [products, total] = await Promise.all([
        Product.find(searchQuery, { score: { $meta: 'textScore' } })
          .sort({ score: { $meta: 'textScore' } })
          .skip(skip)
          .limit(limit)
          .populate('category', 'name slug'),
        Product.countDocuments(searchQuery),
      ]);

      return {
        products,
        pagination: {
          page,
          limit,
          total,
          totalPages: Math.ceil(total / limit),
        },
      };
    } catch (error) {
      logger.error('Search products error:', error);
      throw error;
    }
  }

  async update(productId, data) {
    try {
      const product = await Product.findById(productId);

      if (!product) {
        throw new Error('Product not found');
      }

      if (data.category && data.category !== product.category.toString()) {
        const newCategory = await Category.findById(data.category);
        if (!newCategory || !newCategory.isActive) {
          throw new Error('Invalid or inactive category');
        }

        await Category.findByIdAndUpdate(product.category, {
          $inc: { productCount: -1 },
        });
        await Category.findByIdAndUpdate(data.category, {
          $inc: { productCount: 1 },
        });
      }

      Object.keys(data).forEach((key) => {
        if (data[key] !== undefined && key !== '_id') {
          product[key] = data[key];
        }
      });

      await product.save();

      logger.info(`Product updated: ${product.name} (${product._id})`);

      return product;
    } catch (error) {
      logger.error('Update product error:', error);
      throw error;
    }
  }

  async delete(productId) {
    try {
      const product = await Product.findById(productId);

      if (!product) {
        throw new Error('Product not found');
      }

      product.isActive = false;
      product.status = 'archived';
      await product.save();

      await Category.findByIdAndUpdate(product.category, {
        $inc: { productCount: -1 },
      });

      logger.info(`Product deleted (soft): ${product.name} (${product._id})`);

      return { message: 'Product deleted successfully' };
    } catch (error) {
      logger.error('Delete product error:', error);
      throw error;
    }
  }

  async addAttribute(productId, name, value, type = 'string', unit = null) {
    try {
      const product = await Product.findById(productId);

      if (!product) {
        throw new Error('Product not found');
      }

      product.setAttribute(name, value, type, unit);
      await product.save();

      return product;
    } catch (error) {
      logger.error('Add attribute error:', error);
      throw error;
    }
  }

  async getAll(options = {}) {
    try {
      const {
        page = 1,
        limit = 20,
        sort = 'createdAt',
        order = 'desc',
        status,
        category,
        search,
        tenantId,
      } = options;

      const query = applyTenantScope({}, tenantId);

      if (status) query.status = status;
      if (category) query.category = category;
      if (search) query.name = { $regex: search, $options: 'i' };

      const skip = (page - 1) * limit;
      const sortObj = { [sort]: order === 'asc' ? 1 : -1 };

      const [products, total] = await Promise.all([
        Product.find(query).sort(sortObj).skip(skip).limit(limit).populate('category', 'name slug'),
        Product.countDocuments(query),
      ]);

      return {
        products,
        pagination: {
          page,
          limit,
          total,
          totalPages: Math.ceil(total / limit),
        },
      };
    } catch (error) {
      logger.error('Get all products error:', error);
      throw error;
    }
  }
}

export default new ProductService();
