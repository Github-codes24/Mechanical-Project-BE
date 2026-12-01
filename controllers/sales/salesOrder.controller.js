const mongoose = require("mongoose");
const moment = require("moment");
const User = require("../../models/userModel");
const Product = require("../../models/productModel");
const { resolveProductPrice } = require("../../utils/productPricingHelper");
const SalesOrder = require("../../models/salesOrderModel");
const Order = require("../../models/orderModel");
const KYC = require("../../models/kycModel");
const adminNotification = require("../../models/adminNotificationModel");
const { createNotificationForAdmin } = require("../../utils/socketHandler");
const generateOrderId = require("../../utils/generateOrderId");
const { formatCurrency, formatOrderId, formatDateTime, getDateRange } = require("./salesDashboard.controller");
const { resolveExecutiveLocation } = require("../../utils/trackingHelper");
const {
  getExecutiveCustomerFilter,
  isCustomerVisibleToExecutive,
  getAccessibleCustomersForExecutive,
  buildExecutiveOrderScopeQuery,
  fetchMergedOrdersForScope,
} = require("../../utils/customerAccessHelper");

/**
 * Generate a clean Sales Order ID (e.g. ODN000000123)
 */
const generateSalesOrderId = async () => {
  try {
    const lastSalesOrder = await SalesOrder.findOne({}, null, { sort: { createdAt: -1 } });
    if (lastSalesOrder && lastSalesOrder.orderId) {
      const numericPart = lastSalesOrder.orderId.replace(/\D/g, "");
      if (numericPart) {
        const nextNum = parseInt(numericPart, 10) + 1;
        return `ODN${nextNum.toString().padStart(9, "0")}`;
      }
    }
    const count = await SalesOrder.countDocuments();
    return `ODN${(count + 1).toString().padStart(9, "0")}`;
  } catch (error) {
    return `ODN${Date.now().toString().slice(-9)}`;
  }
};

/**
 * 1. FORM HELPER: SELECT CUSTOMER DROPDOWN (Searchable)
 * Route: GET /api/sales/orders/form/customers
 */
const getFormCustomers = async (req, res) => {
  try {
    const search = typeof req.query.search === "string" ? req.query.search.trim() : "";
    const parsedLimit = parseInt(req.query.limit, 10);
    const limit = !isNaN(parsedLimit) && parsedLimit > 0 ? parsedLimit : 500;

    // 1. Fetch user IDs that have approved KYC status
    const approvedUserIds = await KYC.distinct("userId", {
      status: { $regex: /^approved$/i },
    });

    const executiveFilter = getExecutiveCustomerFilter(req.salesExecutive);
    const andConditions = [
      { _id: { $in: approvedUserIds } },
      { isBlock: false },
      executiveFilter,
    ];

    if (search) {
      andConditions.push({
        $or: [
          { fullName: { $regex: search, $options: "i" } },
          { phone: { $regex: search, $options: "i" } },
          { address: { $regex: search, $options: "i" } },
          { userId: { $regex: search, $options: "i" } },
        ],
      });
    }

    const query = { $and: andConditions };

    const customers = await User.find(query)
      .select("_id userId fullName phone address image customerType totalWithTaxOrdersPendingAmount totalWithoutTaxOrdersPendingAmount")
      .sort({ fullName: 1 })
      .limit(limit)
      .lean();

    const formatted = customers.map((c) => ({
      _id: c._id,
      userId: c.userId,
      fullName: c.fullName || "Customer",
      phone: c.phone || "",
      address: c.address || "",
      image: c.image || null,
      customerType: c.customerType || "",
      outstandingAmount:
        (c.totalWithTaxOrdersPendingAmount || 0) +
        (c.totalWithoutTaxOrdersPendingAmount || 0),
    }));

    return res.status(200).json({
      success: true,
      message: "Customers for order dropdown fetched successfully",
      data: formatted,
    });
  } catch (error) {
    console.error("getFormCustomers Error:", error);
    return res.status(500).json({
      success: false,
      message: "Server error while fetching customers",
      error: error.message,
    });
  }
};

/**
 * 2. FORM HELPER: PRODUCT CATEGORIES DROPDOWN (Searchable)
 * Route: GET /api/sales/orders/form/categories
 */
const getFormCategories = async (req, res) => {
  try {
    const search = typeof req.query.search === "string" ? req.query.search.trim().toLowerCase() : "";
    let categories = await Product.distinct("category", { isVisible: { $ne: false } });

    // Clean and filter nulls/empties
    categories = categories
      .filter((c) => c && typeof c === "string" && c.trim().length > 0)
      .map((c) => c.trim());

    if (search) {
      categories = categories.filter((c) => c.toLowerCase().includes(search));
    }

    // Capitalize for clean display (e.g. "engine oil" -> "Engine Oil")
    const formattedCategories = categories.map((cat) => ({
      raw: cat,
      displayName: cat
        .split(" ")
        .map((word) => word.charAt(0).toUpperCase() + word.slice(1).toLowerCase())
        .join(" "),
    }));

    return res.status(200).json({
      success: true,
      message: "Product categories fetched successfully",
      data: formattedCategories,
    });
  } catch (error) {
    console.error("getFormCategories Error:", error);
    return res.status(500).json({
      success: false,
      message: "Server error while fetching categories",
      error: error.message,
    });
  }
};

/**
 * 3. FORM HELPER: SEARCH PRODUCT DROPDOWN (Searchable + Stock Tag)
 * Route: GET /api/sales/orders/form/products
 */
const getFormProducts = async (req, res) => {
  try {
    const search = typeof req.query.search === "string" ? req.query.search.trim() : "";
    const category = typeof req.query.category === "string" ? req.query.category.trim() : "";

    let customerType = "retailer";
    const targetUserId = req.query.customerId || req.query.userId;
    if (targetUserId) {
      const cleanId = String(targetUserId).trim();
      let customer = null;
      if (mongoose.Types.ObjectId.isValid(cleanId)) {
        customer = await User.findById(cleanId).select("customerType");
      }
      if (!customer) {
        customer = await User.findOne({ userId: cleanId }).select("customerType");
      }
      if (!customer) {
        customer = await User.findOne({ phone: cleanId }).select("customerType");
      }
      if (customer && customer.customerType) {
        customerType = customer.customerType;
      }
    }
    const taxType = (req.query.taxType || "withTax").toString().trim();

    const query = { isVisible: { $ne: false } };

    if (category) {
      query.category = { $regex: new RegExp("^" + category + "$", "i") };
    }

    if (search) {
      query.name = { $regex: search, $options: "i" };
    }

    const products = await Product.find(query)
      .select("_id name category price totalAmountWithTax totalAmountWithOutTax wholesalerTaxInvoicePrice wholesalerTaxInvoiceDiscount wholesalerTaxInvoiceAmount wholesalerDeliveryNotePrice wholesalerDeliveryNoteDiscount wholesalerDeliveryNoteAmount retailerTaxInvoicePrice retailerTaxInvoiceDiscount retailerTaxInvoiceAmount retailerDeliveryNotePrice retailerDeliveryNoteDiscount retailerDeliveryNoteAmount image stock points tax discount description")
      .sort({ name: 1 })
      .limit(50)
      .lean();

    const formatted = products.map((p) => {
      const resolved = resolveProductPrice(p, customerType, taxType);
      const unitPrice = resolved.price;
      const stockCount = p.stock !== undefined && p.stock !== null ? Number(p.stock) : 100;
      const isAvailable = stockCount > 0;

      return {
        _id: p._id,
        name: p.name,
        category: p.category,
        price: unitPrice,
        formattedPrice: formatCurrency(unitPrice),
        image: Array.isArray(p.image) ? (p.image[0] || null) : (p.image || null),
        stock: stockCount,
        isAvailable,
        stockStatus: isAvailable ? "Available" : "Out of stock",
        tax: resolved.tax,
        discount: resolved.discount,
        description: p.description || "",
        totalAmountWithTax: resolved.totalAmountWithTax,
        totalAmountWithOutTax: resolved.totalAmountWithOutTax,
        withoutTax: resolved.withoutTax,
        pricing: resolved.pricing,
      };
    });

    return res.status(200).json({
      success: true,
      message: "Products for order dropdown fetched successfully",
      data: formatted,
    });
  } catch (error) {
    console.error("getFormProducts Error:", error);
    return res.status(500).json({
      success: false,
      message: "Server error while fetching products",
      error: error.message,
    });
  }
};

/**
 * 4. CREATE SALES EXECUTIVE ORDER
 * Route: POST /api/sales/orders/create
 */
const createSalesOrder = async (req, res) => {
  try {
    const executive = req.salesExecutive;
    const { userId, products, discountPercentage = 0, orderRemark = "" } = req.body;

    // 1. Validate customer ID presence and resolve customer
    if (!userId) {
      return res.status(400).json({
        success: false,
        message: "Customer (userId) is required",
      });
    }

    let customer = null;
    const cleanUserId = String(userId).trim();
    if (mongoose.Types.ObjectId.isValid(cleanUserId)) {
      customer = await User.findById(cleanUserId);
    }
    if (!customer) {
      customer = await User.findOne({ userId: cleanUserId });
    }
    if (!customer) {
      customer = await User.findOne({ phone: cleanUserId });
    }

    if (!customer) {
      return res.status(404).json({
        success: false,
        message: "Customer not found",
      });
    }

    if (customer.isBlock) {
      return res.status(400).json({
        success: false,
        message: "This customer account is blocked and cannot place orders",
      });
    }

    // 2. Validate products array presence and length
    if (!products || !Array.isArray(products) || products.length === 0) {
      return res.status(400).json({
        success: false,
        message: "At least one product is required in the order",
      });
    }

    // 3. Validate product items format and quantities
    for (const item of products) {
      const { productId, quantity } = item;

      if (!productId || !mongoose.Types.ObjectId.isValid(productId)) {
        return res.status(400).json({
          success: false,
          message: `Invalid productId: ${productId}`,
        });
      }

      const parsedQty = parseInt(quantity, 10);
      if (isNaN(parsedQty) || parsedQty <= 0) {
        return res.status(400).json({
          success: false,
          message: `Invalid quantity for product ${productId}. Quantity must be 1 or more.`,
        });
      }
    }

    // 4.1 Verify customer is accessible to this executive (Retailer in city OR assigned Wholesaler)
    if (!isCustomerVisibleToExecutive(customer, executive)) {
      return res.status(403).json({
        success: false,
        message: "You are not authorized to create orders for this customer. Access is restricted to retailers in your assigned city and wholesalers assigned to you.",
      });
    }

    // Verify customer KYC status is approved
    const customerKyc = await KYC.findOne({ userId: customer._id });
    if (!customerKyc || (customerKyc.status || "").toLowerCase() !== "approved") {
      return res.status(400).json({
        success: false,
        message: "Cannot place order for an unverified customer. Customer KYC must be approved first.",
      });
    }

    let calculatedSubTotal = 0;
    const items = [];

    for (const item of products) {
      const { productId, quantity } = item;
      const parsedQty = parseInt(quantity, 10);

      const productDoc = await Product.findById(productId);
      if (!productDoc) {
        return res.status(404).json({
          success: false,
          message: `Product with ID ${productId} not found`,
        });
      }

      if (productDoc.isVisible === false) {
        return res.status(400).json({
          success: false,
          message: `Product '${productDoc.name}' is currently unavailable/hidden for orders`,
        });
      }

      if (productDoc.stock !== undefined && productDoc.stock < parsedQty) {
        return res.status(400).json({
          success: false,
          message: `Insufficient stock for '${productDoc.name}'. Available: ${productDoc.stock}`,
        });
      }

      const targetTaxType = req.body.taxType || "withTax";
      const customerAccountType = (customer && customer.customerType && String(customer.customerType).trim()) || "retailer";
      const resolved = resolveProductPrice(productDoc, customerAccountType, targetTaxType);
      const unitPrice = Number(resolved.price || 0);
      const lineTotal = Number((unitPrice * parsedQty).toFixed(2));
      calculatedSubTotal += lineTotal;

      items.push({
        productId: productDoc._id,
        name: productDoc.name,
        quantity: parsedQty,
        amount: unitPrice,
        productsTotalAmount: lineTotal,
        image: Array.isArray(productDoc.image) ? productDoc.image : (productDoc.image ? [productDoc.image] : []),
        category: productDoc.category || "",
        tax: resolved.tax,
        discount: resolved.discount,
        description: productDoc.description || "",
        totalAmountWithTax: resolved.totalAmountWithTax,
        totalAmountWithOutTax: resolved.totalAmountWithOutTax,
        withoutTax: resolved.withoutTax,
      });
    }

    // 3. Discount calculations
    const cleanDiscountPct = Math.max(0, Math.min(100, Number(discountPercentage) || 0));
    const discountAmount = Number(((calculatedSubTotal * cleanDiscountPct) / 100).toFixed(2));
    const totalPayableAmount = Number(Math.max(0, calculatedSubTotal - discountAmount).toFixed(2));
    const subTotal = Number(calculatedSubTotal.toFixed(2));

    // 4. Delivery Details
    const deliveryDetails = {
      name: customer.fullName || customer.userId || "Customer",
      phone: customer.phone || "",
      address: customer.address || "",
      email: customer.email || "",
    };

    // 5. Unique Order ID
    const orderId = await generateSalesOrderId();

    // 5.5 Resolve Executive GPS Location & Full Address
    const executiveLocation = await resolveExecutiveLocation(executive?._id, req.body, req.headers);

    // 6. Save in dedicated SalesOrder collection
    const newSalesOrder = new SalesOrder({
      orderId,
      salesExecutiveId: executive._id,
      userId: customer._id,
      products: items,
      deliveryDetails,
      subTotal,
      discountPercentage: cleanDiscountPct,
      discountAmount,
      totalAmount: totalPayableAmount,
      paidAmount: 0,
      pendingAmount: totalPayableAmount,
      deliveryCharge: 0,
      status: "Pending",
      executiveLocation: executiveLocation || null,
      orderRemark: orderRemark ? orderRemark.toString().trim() : "",
      date: new Date(),
    });

    const savedOrder = await newSalesOrder.save();

    // 7. Trigger Real-Time Admin Notification
    try {
      const notifProducts = items.map((p) => ({
        productId: p.productId,
        name: p.name,
        quantity: p.quantity,
        price: p.amount,
      }));
      const totalQty = items.reduce((sum, p) => sum + p.quantity, 0);

      const notification = new adminNotification({
        orderId: savedOrder._id,
        orderModel: "SalesOrder",
        dummyOrderId: savedOrder.orderId,
        customerName: deliveryDetails.name,
        customerPhone: deliveryDetails.phone,
        orderType: "salesOrder",
        salesExecutiveId: executive?._id || null,
        salesExecutiveName: executive?.executiveName || "",
        products: notifProducts,
        totalPrice: totalPayableAmount,
        totalQuantity: totalQty,
        isRead: false,
      });
      await notification.save();
      await createNotificationForAdmin(notification);
      console.log(`[createSalesOrder] Real-time admin notification sent for Sales Order ${savedOrder.orderId} by ${executive?.executiveName || "Sales Executive"}`);
    } catch (notifErr) {
      console.error("Admin notification error in createSalesOrder:", notifErr);
    }

    // 8. Update customer outstanding balance
    customer.totalWithTaxOrdersPendingAmount =
      Number(((customer.totalWithTaxOrdersPendingAmount || 0) + totalPayableAmount).toFixed(2));
    await customer.save();

    return res.status(201).json({
      success: true,
      message: "Order Successfully Created",
      data: {
        _id: savedOrder._id,
        orderId: savedOrder.orderId,
        formattedOrderId: formatOrderId(savedOrder.orderId),
        status: savedOrder.status,
        date: savedOrder.date,
        dateTimeFormatted: formatDateTime(savedOrder.date),
        deliveryDetails: savedOrder.deliveryDetails,
        products: savedOrder.products.map((p) => ({
          productId: p.productId,
          name: p.name,
          quantity: p.quantity,
          amount: p.amount,
          productsTotalAmount: p.productsTotalAmount,
          image: p.image?.[0] || null,
        })),
        amountDetails: {
          subTotal: savedOrder.subTotal,
          formattedSubTotal: formatCurrency(savedOrder.subTotal),
          discountPercentage: savedOrder.discountPercentage,
          discountAmount: savedOrder.discountAmount,
          formattedDiscountAmount: `- ${formatCurrency(savedOrder.discountAmount)}`,
          totalAmount: savedOrder.totalAmount,
          formattedTotalAmount: formatCurrency(savedOrder.totalAmount),
          totalAmountPaid: savedOrder.paidAmount,
          formattedTotalAmountPaid: formatCurrency(savedOrder.paidAmount),
        },
        customer: {
          _id: customer._id,
          fullName: customer.fullName || "Customer",
          phone: customer.phone || "",
          address: customer.address || "",
          image: customer.image || null,
        },
      },
    });
  } catch (error) {
    console.error("createSalesOrder Error:", error);
    return res.status(500).json({
      success: false,
      message: "Server error while creating order",
      error: error.message,
    });
  }
};

/**
 * 5. GET ORDER DETAILS (Order Details Screen)
 * Route: GET /api/sales/orders/details/:orderId
 */
const getSalesOrderDetails = async (req, res) => {
  try {
    const executive = req.salesExecutive;
    const { orderId } = req.params;

    if (!orderId) {
      return res.status(400).json({
        success: false,
        message: "orderId is required",
      });
    }

    const cleanId = orderId.toString().replace(/^#/, "").trim();

    const idOrClauses = [
      { orderId: cleanId },
      { orderId: `#${cleanId}` },
    ];
    if (mongoose.Types.ObjectId.isValid(cleanId)) {
      idOrClauses.push({ _id: new mongoose.Types.ObjectId(cleanId) });
    }

    const userSelect =
      "fullName phone address image customerType city isBlock salesExecutiveId salesExecutiveIds";

    let fromSalesOrder = true;
    let order = await SalesOrder.findOne({ $or: idOrClauses })
      .populate("userId", userSelect)
      .lean();

    // If not found in SalesOrder, check main Order collection (customer/admin/approved orders)
    if (!order) {
      fromSalesOrder = false;
      order = await Order.findOne({ $or: idOrClauses })
        .populate("userId", userSelect)
        .lean();
    }

    if (!order) {
      return res.status(404).json({
        success: false,
        message: "Order not found or does not belong to your account",
      });
    }

    const isCreatedByExec = Boolean(
      order.salesExecutiveId &&
        executive &&
        order.salesExecutiveId.toString() === executive._id.toString()
    );

    let customerDoc =
      order.userId && typeof order.userId === "object" && order.userId._id
        ? order.userId
        : null;
    if (!customerDoc && order.userId) {
      customerDoc = await User.findById(order.userId).select(userSelect).lean();
    }

    const isAssignedCustomerOrder = customerDoc
      ? isCustomerVisibleToExecutive(customerDoc, executive)
      : false;

    if (!isCreatedByExec && !isAssignedCustomerOrder) {
      return res.status(403).json({
        success: false,
        message: "Access denied. This order does not belong to your assigned customers.",
      });
    }

    const customerName = order.deliveryDetails?.name || order.userId?.fullName || "Customer";
    const customerPhone = order.deliveryDetails?.phone || order.userId?.phone || "";
    const customerAddress = order.deliveryDetails?.address || order.userId?.address || "";
    const customerImage = order.userId?.image || null;

    const subTotal = order.subTotal || order.totalProductsAmount || order.totalAmount || 0;
    const discountAmount = order.discountAmount || 0;
    const discountPercentage = order.discountPercentage || 0;
    const totalAmount = order.totalAmount || 0;
    const paidAmount = order.paidAmount || 0;

    return res.status(200).json({
      success: true,
      message: "Order details retrieved successfully",
      data: {
        _id: order._id,
        orderId: order.orderId,
        formattedOrderId: formatOrderId(order.orderId),
        status: order.status || "Pending",
        source: fromSalesOrder ? "salesOrder" : "order",
        orderCreatedBy: order.orderCreatedBy || "salesExecutive",
        isAddedByYou: isCreatedByExec,
        date: order.date || order.createdAt,
        dateTimeFormatted: formatDateTime(order.date || order.createdAt),
        deliveryAddress: customerAddress,
        executiveLocation: order.executiveLocation || null,
        products: (order.products || []).map((p) => ({
          productId: p.productId,
          name: p.name,
          quantity: p.quantity,
          price: p.amount,
          formattedPrice: formatCurrency(p.amount),
          productsTotalAmount: p.productsTotalAmount,
          formattedProductsTotalAmount: formatCurrency(p.productsTotalAmount),
          image: Array.isArray(p.image) ? (p.image[0] || null) : (p.image || null),
        })),
        amountDetails: {
          subTotal,
          formattedSubTotal: formatCurrency(subTotal),
          discountPercentage,
          discountAmount,
          formattedDiscountAmount: discountAmount > 0 ? `- ${formatCurrency(discountAmount)}` : formatCurrency(0),
          totalAmount,
          formattedTotalAmount: formatCurrency(totalAmount),
          totalAmountPaid: paidAmount,
          formattedTotalAmountPaid: formatCurrency(paidAmount),
        },
        customer: {
          _id: order.userId?._id || null,
          fullName: customerName,
          phone: customerPhone,
          address: customerAddress,
          image: customerImage,
        },
      },
    });
  } catch (error) {
    console.error("getSalesOrderDetails Error:", error);
    return res.status(500).json({
      success: false,
      message: "Server error while fetching order details",
      error: error.message,
    });
  }
};

/**
 * 6. GET ORDERS FOR ASSIGNED CUSTOMERS & CREATED BY THIS SALES EXECUTIVE (Orders Tab / View All)
 * Route: GET /api/sales/orders
 */
const getSalesExecutiveOrders = async (req, res) => {
  try {
    const executive = req.salesExecutive;
    const page = Math.max(1, parseInt(req.query.page, 10) || 1);
    const limit = Math.max(1, Math.min(100, parseInt(req.query.limit, 10) || 10));
    const skip = (page - 1) * limit;
    const search = typeof req.query.search === "string" ? req.query.search.trim() : "";
    const status = typeof req.query.status === "string" ? req.query.status.trim() : "";
    const orderId = typeof req.query.orderId === "string" ? req.query.orderId.trim() : "";
    const customerId = req.query.customerId || req.query.userId;

    let scopeQuery;
    if (customerId) {
      const cleanCust = customerId.toString().trim();
      let targetCustomer = null;
      if (mongoose.Types.ObjectId.isValid(cleanCust)) {
        targetCustomer = await User.findById(cleanCust)
          .select("_id userId customerType city address isBlock salesExecutiveId salesExecutiveIds")
          .lean();
      }
      if (!targetCustomer) {
        targetCustomer = await User.findOne({ userId: cleanCust })
          .select("_id userId customerType city address isBlock salesExecutiveId salesExecutiveIds")
          .lean();
      }

      if (!targetCustomer) {
        return res.status(404).json({
          success: false,
          message: "Customer not found",
        });
      }

      if (isCustomerVisibleToExecutive(targetCustomer, executive)) {
        scopeQuery = { userId: targetCustomer._id };
      } else {
        scopeQuery = { salesExecutiveId: executive._id, userId: targetCustomer._id };
      }
    } else {
      const { customerObjectIds } = await getAccessibleCustomersForExecutive(executive);
      scopeQuery = buildExecutiveOrderScopeQuery(executive, customerObjectIds);
    }

    const timeframe = req.query.timeframe;
    const startDate = req.query.startDate;
    const endDate = req.query.endDate;
    const dateRange =
      timeframe || (startDate && endDate)
        ? getDateRange(timeframe, startDate, endDate)
        : null;

    const allMergedOrders = await fetchMergedOrdersForScope(scopeQuery, {
      status,
      orderId,
      search,
      dateRange,
      populateUser: true,
    });

    const totalRecords = allMergedOrders.length;
    const totalPages = Math.ceil(totalRecords / limit) || (totalRecords === 0 ? 0 : 1);
    const paginatedOrders = allMergedOrders.slice(skip, skip + limit);

    const formattedOrders = paginatedOrders.map((o) => {
      const customerName =
        o.deliveryDetails?.name ||
        o.userId?.fullName ||
        "Customer";
      const address =
        o.deliveryDetails?.address ||
        o.userId?.address ||
        "";
      const phone =
        o.deliveryDetails?.phone ||
        o.userId?.phone ||
        "";
      const isAddedByYou = Boolean(
        o.salesExecutiveId &&
          executive?._id &&
          o.salesExecutiveId.toString() === executive._id.toString()
      );

      return {
        _id: o._id,
        orderId: o.orderId,
        formattedOrderId: formatOrderId(o.orderId),
        status: o.status,
        source: o._sourceCollection || "salesOrder",
        orderCreatedBy: o.orderCreatedBy || "salesExecutive",
        isAddedByYou,
        customerId: o.userId?._id || o.userId || null,
        customerName: customerName.trim(),
        address: address.trim(),
        phone: phone.trim(),
        date: o.date || o.createdAt,
        dateTimeFormatted: formatDateTime(o.date || o.createdAt),
        totalAmount: o.totalAmount,
        formattedTotalAmount: formatCurrency(o.totalAmount),
        itemCount: Array.isArray(o.products) ? o.products.length : 0,
      };
    });

    return res.status(200).json({
      success: true,
      message: "Sales executive orders retrieved successfully",
      pagination: {
        totalRecords,
        currentPage: page,
        totalPages,
        limit,
        hasNextPage: page < totalPages,
        hasPrevPage: page > 1,
      },
      data: formattedOrders,
    });
  } catch (error) {
    console.error("getSalesExecutiveOrders Error:", error);
    return res.status(500).json({
      success: false,
      message: "Server error while fetching orders",
      error: error.message,
    });
  }
};

module.exports = {
  getFormCustomers,
  getFormCategories,
  getFormProducts,
  createSalesOrder,
  getSalesOrderDetails,
  getSalesExecutiveOrders,
  generateSalesOrderId,
};
