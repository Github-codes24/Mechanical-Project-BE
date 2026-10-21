const mongoose = require("mongoose");
const AdminNotification = require("../models/adminNotificationModel");
const Product = require("../models/productModel");
const { createNotificationForAdmin } = require("./socketHandler");

/**
 * Checks a product's current sellable stock against its safety threshold.
 * If stock is at or below the safety threshold (or out of stock), creates
 * or updates an active real-time AdminNotification.
 * If stock is replenished above threshold, auto-resolves (marks read) pending alerts.
 *
 * @param {Object} product - Product document or object with _id, name, stock, minSafetyStock, category
 * @returns {Promise<Object|null>} The created/updated notification or null
 */
const checkAndNotifyLowStock = async (product) => {
  try {
    if (!product || !product._id) return null;

    const currentStock = Number(product.stock !== undefined && product.stock !== null ? product.stock : 0);
    const minSafety =
      product.minSafetyStock !== null &&
      product.minSafetyStock !== undefined &&
      product.minSafetyStock !== ""
        ? Number(product.minSafetyStock)
        : null;

    // Check if safety stock is configured or stock is zero/negative
    const isOutOfStock = currentStock <= 0;
    const isLowStock = minSafety !== null && currentStock <= minSafety;

    // If neither low stock nor out of stock, product is Available
    if (!isOutOfStock && !isLowStock) {
      // If stock has been replenished above safety threshold, auto-resolve any active unread alerts
      await AdminNotification.updateMany(
        { productId: product._id, orderType: "lowStock", isRead: false },
        { isRead: true }
      );
      return null;
    }

    const stockStatus = isOutOfStock ? "Out of Stock" : "Low Stock";
    const title = isOutOfStock
      ? `Out of Stock: ${product.name}`
      : `Low Stock: ${product.name}`;

    const message = isOutOfStock
      ? `Product '${product.name}' is Out of Stock (0 units remaining). Please restock immediately.`
      : `Product '${product.name}' is running low on stock. Only ${currentStock} unit(s) left (Safety Threshold: ${minSafety}).`;

    // Check if an unread notification already exists for this product
    let notification = await AdminNotification.findOne({
      productId: product._id,
      orderType: "lowStock",
      isRead: false,
    });

    if (notification) {
      // Update existing notification with latest numbers and refreshed timestamp
      notification.currentStock = currentStock;
      notification.totalQuantity = currentStock;
      notification.minSafetyStock = minSafety;
      notification.stockStatus = stockStatus;
      notification.title = title;
      notification.message = message;
      notification.category = product.category || notification.category || "";
      await notification.save();
    } else {
      // Create new notification for Admin
      notification = new AdminNotification({
        orderId: product._id,
        orderModel: "Product",
        productId: product._id,
        productName: product.name,
        category: product.category || "",
        currentStock,
        minSafetyStock: minSafety,
        stockStatus,
        orderType: "lowStock",
        totalPrice: 0,
        totalQuantity: currentStock,
        dummyOrderId: product.name,
        customerName: product.name,
        title,
        message,
        isRead: false,
      });
      await notification.save();
    }

    // Broadcast real-time alert to all connected Admins via Socket.io
    await createNotificationForAdmin(notification);

    console.log(
      `[LowStockAlert] Admin notification triggered for '${product.name}': ${stockStatus} (Stock: ${currentStock}, Threshold: ${minSafety})`
    );

    return notification;
  } catch (error) {
    console.error("[LowStockAlert] Error in checkAndNotifyLowStock:", error);
    return null;
  }
};

/**
 * Scans all configured products in the database and triggers alerts
 * for any that are currently below their minimum safety stock.
 */
const checkAllProductsLowStock = async () => {
  try {
    const products = await Product.find({
      $or: [
        { isConfigured: true, minSafetyStock: { $ne: null } },
        { stock: { $lte: 0 } },
      ],
    }).lean();

    let alertsTriggered = 0;
    for (const prod of products) {
      const currentStock = Number(prod.stock || 0);
      const minSafety = prod.minSafetyStock !== null && prod.minSafetyStock !== undefined
        ? Number(prod.minSafetyStock)
        : null;

      if (currentStock <= 0 || (minSafety !== null && currentStock <= minSafety)) {
        await checkAndNotifyLowStock(prod);
        alertsTriggered++;
      }
    }

    return alertsTriggered;
  } catch (error) {
    console.error("[LowStockAlert] Error in checkAllProductsLowStock:", error);
    return 0;
  }
};

module.exports = {
  checkAndNotifyLowStock,
  checkAllProductsLowStock,
};
