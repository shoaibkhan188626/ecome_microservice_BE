import { splitOrderByVendor } from './vendor-split.js';
import Order from '../entities/order.js';
import {
  OrderStates,
  OrderEvents,
  canTransition,
  getNextState,
} from '../state-machine/order-states.js';
import {
  createLogger,
  HTTPClient,
  DateHelper,
  TransactionManager,
  AppError,
} from '@ecommerce/common';
import config from '../../config/index.js';
import { fetchAndVerifyPayment } from './payment-verification.js';
import Coupon, { validateCoupon } from '../entities/coupon.js';

const logger = createLogger('order-service', config.logLevel, config.isProduction);

/**
 * Order Service - Business Logic for Order Management
 *
 * UPDATED: Now uses TransactionManager with Outbox Pattern for reliability
 */
class OrderService {
  constructor(redisClient) {
    this.redis = redisClient;
    this.cartService = new HTTPClient(config.services.cart);
    this.inventoryService = new HTTPClient(config.services.inventory);
    this.catalogService = new HTTPClient(config.services.catalog);
    this.paymentService = new HTTPClient(config.services.payment);
    this.transactionManager = new TransactionManager(); // ADDED
  }

  /**
   * Create order from cart (COMMAND) - WITH TRANSACTION & OUTBOX
   *
   * Key Changes:
   * 1. Uses MongoDB transaction for atomicity
   * 2. Creates outbox event in same transaction
   * 3. Background worker publishes event to RabbitMQ
   */
  async createOrder(userId, orderData, idempotencyKey = null) {
    try {
      // Check idempotency first (outside transaction - fast check)
      if (idempotencyKey) {
        const existingOrder = await Order.findOne({ idempotencyKey });
        if (existingOrder) {
          logger.info(`Idempotent request detected: ${idempotencyKey}`);
          return existingOrder;
        }
      }

      // Get user's cart
      const cartResponse = await this.cartService.get('/api/cart', {
        headers: { Authorization: `Bearer ${orderData.token}` },
      });

      if (
        !cartResponse.success ||
        !cartResponse.data.items ||
        cartResponse.data.items.length === 0
      ) {
        throw new AppError('Cart is empty', 400);
      }

      const cart = cartResponse.data;

      let coupon = null;
      let couponDiscount = 0;
      if (orderData.couponCode) {
        coupon = await Coupon.findOne({
          code: orderData.couponCode.toUpperCase(),
          tenantId: orderData.tenantId ?? cart.tenantId ?? null,
        });
        const result = validateCoupon(coupon, cart.total);
        if (!result.valid) {
          throw new AppError(result.reason, 400);
        }
        couponDiscount = result.discount;
      }
      // Reserve inventory BEFORE transaction (external service call).
      // Track what was actually reserved so any later failure can release
      // it instead of leaking reserved stock.
      const reservationId = `order_${Date.now()}_${userId}`;
      const reservedItems = [];
      const releaseReservations = async () => {
        for (const item of reservedItems) {
          try {
            await this.inventoryService.post('/api/inventory/release', {
              sku: item.sku,
              quantity: item.quantity,
              reservationId,
            });
          } catch (releaseError) {
            logger.error('Failed to release reservation after order failure:', releaseError);
          }
        }
      };

      try {
        for (const item of cart.items) {
          await this.inventoryService.post('/api/inventory/reserve', {
            sku: item.sku,
            quantity: item.quantity,
            reservationId,
            ttl: config.order.expiryMinutes * 60,
          });
          reservedItems.push(item);
        }
      } catch (error) {
        logger.error('Inventory reservation failed:', error);
        await releaseReservations();
        throw new AppError('Insufficient stock for one or more items', 400);
      }

      // START TRANSACTION WITH OUTBOX EVENT
      let order;
      let outboxEvent;
      try {
        ({ result: order, outboxEvent } = await this.transactionManager.withOutboxEvent(
          async (session) => {
            // Calculate order totals
            const { shippingAddress, billingAddress, paymentMethod, shippingMethod } = orderData;

            const subtotal = cart.total;
            const discount = couponDiscount;
            const tax = this.calculateTax(subtotal - discount);
            const shippingCost = this.calculateShipping(shippingMethod, shippingAddress);
            const total = subtotal - discount + tax + shippingCost;

            // Create order (within transaction)
            const order = new Order({
              userId,
              items: cart.items.map((item) => ({
                productId: item.productId,
                vendorId: item.vendorId || null,
                variantId: item.variantId,
                sku: item.sku,
                name: item.name,
                price: item.price,
                quantity: item.quantity,
                image: item.image,
                attributes: item.attributes,
              })),
              vendorOrders: splitOrderByVendor(cart.items),
              tenantId: orderData.tenantId ?? cart.tenantId ?? null,
              subtotal,
              tax,
              shippingCost,
              discount,
              couponCode: coupon ? coupon.code : null,
              total,
              currency: config.defaultCurrency,
              shippingAddress,
              billingAddress,
              paymentMethod,
              shippingMethod: shippingMethod || 'standard',
              status: OrderStates.PENDING,
              paymentStatus: 'pending',
              reservationId,
              reservationExpiry: DateHelper.addMinutes(new Date(), config.order.expiryMinutes),
              expiresAt: DateHelper.addMinutes(new Date(), config.order.expiryMinutes),
              idempotencyKey,
            });

            // Add initial state to history
            order.stateHistory.push({
              to: OrderStates.PENDING,
              event: 'order_created',
              timestamp: new Date(),
              reason: 'Order created',
            });

            await order.save({ session });
            if (coupon) {
              await Coupon.updateOne({ _id: coupon._id }, { $inc: { usedCount: 1 } }, { session });
            }

            return order;
          },
          {
            eventType: 'order.created', // This will be published to RabbitMQ
            aggregateType: 'order',
            payload: {
              orderId: null, // Will be set to order._id after creation
              orderNumber: null, // Will be set after creation
              userId,
              total: cart.total,
              itemCount: cart.items.length,
              items: cart.items.map((i) => ({
                sku: i.sku,
                quantity: i.quantity,
                price: i.price,
              })),
              reservationId,
              status: 'pending',
            },
            correlationId: idempotencyKey || `corr_${Date.now()}`,
          },
        ));
      } catch (error) {
        await releaseReservations();
        throw error;
      }

      // Update outbox payload with actual order ID and number
      outboxEvent.payload.orderId = order._id.toString();
      outboxEvent.payload.orderNumber = order.orderNumber;
      outboxEvent.aggregateId = order._id.toString();
      await outboxEvent.save();

      // Clear cart (non-critical, outside transaction)
      try {
        await this.cartService.delete('/api/cart', {
          headers: { Authorization: `Bearer ${orderData.token}` },
        });
      } catch (error) {
        logger.warn('Failed to clear cart:', error);
        // Non-critical - continue
      }

      logger.info(
        `Order created: ${order.orderNumber} for user ${userId}, outbox event: ${outboxEvent.eventId}`,
      );

      return order;
    } catch (error) {
      logger.error('Create order error:', error);
      throw error;
    }
  }

  /**
   * Process payment (COMMAND) - WITH TRANSACTION & OUTBOX
   */
  async processPayment(orderId, paymentData, actor = null) {
    try {
      const order = await Order.findById(orderId);

      if (!order) {
        throw new AppError('Order not found', 404);
      }

      if (!canTransition(order.status, OrderEvents.PAYMENT_RECEIVED)) {
        throw new AppError(`Cannot process payment in ${order.status} state`, 400);
      }

      // Only the order owner (or an admin) may confirm payment.
      if (
        actor &&
        !['admin', 'super_admin'].includes(actor.role) &&
        String(order.userId) !== String(actor.userId)
      ) {
        throw new AppError({ message: 'Access denied', statusCode: 403 });
      }

      // Verify with payment-service (service-authenticated) that the
      // payment exists, belongs to this order/user, matches amount and
      // currency, and is captured/succeeded. Fails closed: on any
      // mismatch/unavailability the order stays pending and inventory
      // is not committed.
      const verifiedPayment = await fetchAndVerifyPayment(
        this.paymentService,
        order,
        paymentData.paymentId,
      ).catch((err) => {
        throw new AppError({ message: err.message, statusCode: err.status || 502 });
      });

      if (verifiedPayment) {
        // Commit inventory and update order in transaction
        const { result: updatedOrder } = await this.transactionManager.withOutboxEvent(
          async (session) => {
            // Commit inventory reservations
            const commitPromises = order.items.map((item) =>
              this.inventoryService.post('/api/inventory/commit', {
                sku: item.sku,
                quantity: item.quantity,
                orderId: order.orderNumber,
              }),
            );

            await Promise.all(commitPromises);

            // Transition to confirmed
            const newState = getNextState(order.status, OrderEvents.PAYMENT_RECEIVED);
            order.transitionTo(newState, OrderEvents.PAYMENT_RECEIVED, null, 'Payment received');
            order.paymentStatus = 'paid';
            order.paymentId = paymentData.paymentId;
            order.paidAt = new Date();

            await order.save({ session });

            return order;
          },
          {
            eventType: 'order.payment_confirmed',
            aggregateType: 'order',
            aggregateId: order._id.toString(),
            payload: {
              orderId: order._id.toString(),
              orderNumber: order.orderNumber,
              userId: order.userId,
              paymentId: paymentData.paymentId,
              amount: order.total,
              paidAt: new Date().toISOString(),
            },
          },
        );

        logger.info(`Payment processed for order: ${order.orderNumber}`);

        return updatedOrder;
      }
    } catch (error) {
      logger.error('Process payment error:', error);
      throw error;
    }
  }

  /**
   * Cancel order (COMMAND) - WITH TRANSACTION & OUTBOX
   */
  async cancelOrder(orderId, reason, performedBy = null) {
    try {
      const order = await Order.findById(orderId);

      if (!order) {
        throw new AppError('Order not found', 404);
      }

      if (!canTransition(order.status, OrderEvents.CANCEL_ORDER)) {
        throw new AppError(`Cannot cancel order in ${order.status} state`, 400);
      }

      // Release inventory reservations if still pending
      if (order.status === OrderStates.PENDING) {
        await this.releaseInventoryReservations(order.reservationId, order.items);
      }

      // Refund if payment was made. Fail closed: if the refund does
      // not succeed, the order is NOT cancelled and stock is untouched,
      // so money and order state can never silently diverge.
      let refund = null;
      if (order.paymentStatus === 'paid') {
        if (!order.paymentId) {
          throw new AppError('Paid order has no paymentId; cannot refund safely', 409);
        }
        try {
          const response = await this.paymentService.post(
            `/api/payments/${order.paymentId}/refund`,
            { reason: reason || 'Order cancelled' },
          );
          refund = response?.data?.refund || response?.refund || null;
          if (!refund?.id) throw new Error('Refund response missing refund id');
        } catch (err) {
          logger.error('Refund failed; order not cancelled:', err);
          throw new AppError(`Refund failed, order not cancelled: ${err.message}`, 502);
        }
        // Restock committed items back into inventory.
        for (const item of order.items) {
          await this.inventoryService.post('/api/inventory/restock', {
            sku: item.sku,
            quantity: item.quantity,
            reason: `Order ${order.orderNumber} cancelled after payment`,
          });
        }
        logger.info(`Refund processed for order: ${order.orderNumber}`);
      }

      // Update order in transaction with outbox event
      const { result: updatedOrder } = await this.transactionManager.withOutboxEvent(
        async (session) => {
          const newState = getNextState(order.status, OrderEvents.CANCEL_ORDER);
          order.transitionTo(newState, OrderEvents.CANCEL_ORDER, performedBy, reason);
          order.cancelledAt = new Date();
          if (refund) {
            order.paymentStatus = 'refunded';
            order.refundId = refund.id;
            order.refundedAt = new Date();
          }
          order.cancellationReason = reason;

          await order.save({ session });

          return order;
        },
        {
          eventType: 'order.cancelled',
          aggregateType: 'order',
          aggregateId: order._id.toString(),
          payload: {
            orderId: order._id.toString(),
            orderNumber: order.orderNumber,
            userId: order.userId,
            reason,
            cancelledAt: new Date().toISOString(),
            refundRequired: order.paymentStatus === 'paid',
          },
        },
      );

      logger.info(`Order cancelled: ${order.orderNumber} - Reason: ${reason}`);

      return updatedOrder;
    } catch (error) {
      logger.error('Cancel order error:', error);
      throw error;
    }
  }

  // ... keep all other methods (getOrderById, getUserOrders, etc.) unchanged ...
  // Just add AppError instead of generic Error for consistency

  /**
   * Get order by ID (QUERY)
   */
  async getOrderById(orderId, userId = null) {
    try {
      const query = { _id: orderId };

      if (userId) {
        query.userId = userId;
      }

      const order = await Order.findOne(query);

      if (!order) {
        throw new AppError('Order not found', 404);
      }

      return order;
    } catch (error) {
      logger.error('Get order error:', error);
      throw error;
    }
  }

  /**
   * Get order by order number (QUERY)
   */
  async getOrderByNumber(orderNumber, userId = null) {
    try {
      const query = { orderNumber };

      if (userId) {
        query.userId = userId;
      }

      const order = await Order.findOne(query);

      if (!order) {
        throw new AppError('Order not found', 404);
      }

      return order;
    } catch (error) {
      logger.error('Get order by number error:', error);
      throw error;
    }
  }

  // ... keep rest of helper methods unchanged ...
  async releaseInventoryReservations(reservationId, items) {
    try {
      const releasePromises = items.map((item) =>
        this.inventoryService
          .post('/api/inventory/release', {
            sku: item.sku,
            quantity: item.quantity,
            reservationId,
          })
          .catch((err) => {
            logger.error(`Failed to release reservation for ${item.sku}:`, err);
          }),
      );

      await Promise.all(releasePromises);
    } catch (error) {
      logger.error('Release reservations error:', error);
    }
  }

  calculateTax(subtotal) {
    const taxRate = 0.1;
    return Math.round(subtotal * taxRate * 100) / 100;
  }

  calculateShipping(method, _address) {
    const rates = {
      standard: 5.0,
      express: 15.0,
      overnight: 30.0,
    };

    return rates[method] || rates.standard;
  }

  /**
   * Get user's orders (QUERY)
   */
  async getUserOrders(userId, options = {}) {
    try {
      const {
        status,
        page = 1,
        limit = 20,
        sort = 'createdAt',
        order = 'desc',
        tenantId,
      } = options;

      const query = { userId };
      if (tenantId !== undefined) query.tenantId = tenantId;

      if (status) {
        query.status = status;
      }

      const skip = (page - 1) * limit;
      const sortObj = { [sort]: order === 'desc' ? -1 : 1 };

      const [orders, total] = await Promise.all([
        Order.find(query).sort(sortObj).skip(skip).limit(limit).lean(),
        Order.countDocuments(query),
      ]);

      return {
        orders,
        pagination: {
          page,
          limit,
          total,
          totalPages: Math.ceil(total / limit),
          hasNext: page < Math.ceil(total / limit),
          hasPrev: page > 1,
        },
      };
    } catch (error) {
      logger.error('Get user orders error:', error);
      throw error;
    }
  }

  /**
   * Get all orders (QUERY) - Admin only
   */
  async getAllOrders(options = {}) {
    try {
      const {
        status,
        paymentStatus,
        page = 1,
        limit = 20,
        sort = 'createdAt',
        order = 'desc',
        search,
        tenantId,
      } = options;

      const query = {};
      if (tenantId !== undefined) query.tenantId = tenantId;

      if (status) {
        query.status = status;
      }

      if (paymentStatus) {
        query.paymentStatus = paymentStatus;
      }

      if (search) {
        query.$or = [
          { orderNumber: { $regex: search, $options: 'i' } },
          { 'shippingAddress.email': { $regex: search, $options: 'i' } },
        ];
      }

      const skip = (page - 1) * limit;
      const sortObj = { [sort]: order === 'desc' ? -1 : 1 };

      const [orders, total] = await Promise.all([
        Order.find(query).sort(sortObj).skip(skip).limit(limit).lean(),
        Order.countDocuments(query),
      ]);

      return {
        orders,
        pagination: {
          page,
          limit,
          total,
          totalPages: Math.ceil(total / limit),
          hasNext: page < Math.ceil(total / limit),
          hasPrev: page > 1,
        },
      };
    } catch (error) {
      logger.error('Get all orders error:', error);
      throw error;
    }
  }

  /**
   * Start processing order (COMMAND) - WITH TRANSACTION & OUTBOX
   */
  async startProcessing(orderId, performedBy = null) {
    try {
      const order = await Order.findById(orderId);

      if (!order) {
        throw new AppError('Order not found', 404);
      }

      if (!canTransition(order.status, OrderEvents.START_PROCESSING)) {
        throw new AppError(`Cannot start processing order in ${order.status} state`, 400);
      }

      const { result: updatedOrder } = await this.transactionManager.withOutboxEvent(
        async (session) => {
          const newState = getNextState(order.status, OrderEvents.START_PROCESSING);
          order.transitionTo(
            newState,
            OrderEvents.START_PROCESSING,
            performedBy,
            'Order processing started',
          );
          order.processingStartedAt = new Date();

          await order.save({ session });
          return order;
        },
        {
          eventType: 'order.processing_started',
          aggregateType: 'order',
          aggregateId: order._id.toString(),
          payload: {
            orderId: order._id.toString(),
            orderNumber: order.orderNumber,
            userId: order.userId,
            performedBy,
            startedAt: new Date().toISOString(),
          },
        },
      );

      logger.info(`Order processing started: ${order.orderNumber}`);
      return updatedOrder;
    } catch (error) {
      logger.error('Start processing error:', error);
      throw error;
    }
  }

  /**
   * Ship order (COMMAND) - WITH TRANSACTION & OUTBOX
   */
  async shipOrder(orderId, shippingData, performedBy = null) {
    try {
      const order = await Order.findById(orderId);

      if (!order) {
        throw new AppError('Order not found', 404);
      }

      if (!canTransition(order.status, OrderEvents.SHIP_ORDER)) {
        throw new AppError(`Cannot ship order in ${order.status} state`, 400);
      }

      const { result: updatedOrder } = await this.transactionManager.withOutboxEvent(
        async (session) => {
          const newState = getNextState(order.status, OrderEvents.SHIP_ORDER);
          order.transitionTo(newState, OrderEvents.SHIP_ORDER, performedBy, 'Order shipped');
          order.trackingNumber = shippingData.trackingNumber;
          order.carrier = shippingData.carrier;
          order.shippedAt = new Date();

          await order.save({ session });
          return order;
        },
        {
          eventType: 'order.shipped',
          aggregateType: 'order',
          aggregateId: order._id.toString(),
          payload: {
            orderId: order._id.toString(),
            orderNumber: order.orderNumber,
            userId: order.userId,
            trackingNumber: shippingData.trackingNumber,
            carrier: shippingData.carrier,
            shippedAt: new Date().toISOString(),
          },
        },
      );

      logger.info(`Order shipped: ${order.orderNumber} - Tracking: ${shippingData.trackingNumber}`);
      return updatedOrder;
    } catch (error) {
      logger.error('Ship order error:', error);
      throw error;
    }
  }

  /**
   * Deliver order (COMMAND) - WITH TRANSACTION & OUTBOX
   */
  async deliverOrder(orderId, performedBy = null) {
    try {
      const order = await Order.findById(orderId);

      if (!order) {
        throw new AppError('Order not found', 404);
      }

      if (!canTransition(order.status, OrderEvents.DELIVER_ORDER)) {
        throw new AppError(`Cannot mark as delivered in ${order.status} state`, 400);
      }

      const { result: updatedOrder } = await this.transactionManager.withOutboxEvent(
        async (session) => {
          const newState = getNextState(order.status, OrderEvents.DELIVER_ORDER);
          order.transitionTo(newState, OrderEvents.DELIVER_ORDER, performedBy, 'Order delivered');
          order.deliveredAt = new Date();

          await order.save({ session });
          return order;
        },
        {
          eventType: 'order.delivered',
          aggregateType: 'order',
          aggregateId: order._id.toString(),
          payload: {
            orderId: order._id.toString(),
            orderNumber: order.orderNumber,
            userId: order.userId,
            deliveredAt: new Date().toISOString(),
          },
        },
      );

      logger.info(`Order delivered: ${order.orderNumber}`);
      return updatedOrder;
    } catch (error) {
      logger.error('Deliver order error:', error);
      throw error;
    }
  }
}

export default OrderService;
