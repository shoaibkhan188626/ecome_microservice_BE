import { ResponseHandler, createLogger } from '@ecommerce/common';
import config from '../../config/index.js';
import Wishlist, { toggleWishlistItem } from '../../domain/entities/wishlist.js';

const logger = createLogger('catalog-service:wishlist', config.logLevel, config.isProduction);

class WishlistController {
  async getMine(req, res) {
    const wishlist = await Wishlist.findOne({
      tenantId: req.tenantId ?? null,
      userId: req.user.id,
    });
    return ResponseHandler.success(res, wishlist || { items: [] });
  }

  async toggle(req, res) {
    try {
      const tenantId = req.tenantId ?? null;
      let wishlist = await Wishlist.findOne({ tenantId, userId: req.user.id });
      if (!wishlist) wishlist = new Wishlist({ tenantId, userId: req.user.id, items: [] });
      const current = wishlist.items.map((i) => String(i.productId));
      const { items, added } = toggleWishlistItem(current, req.params.id);
      wishlist.items = items.map((productId) => ({ productId }));
      await wishlist.save();
      return ResponseHandler.success(res, { added, items: wishlist.items });
    } catch (error) {
      logger.error('Toggle wishlist error:', error);
      return ResponseHandler.error(res, 'WISHLIST_FAILED', 'Failed to update wishlist', 500);
    }
  }
}

export default new WishlistController();
