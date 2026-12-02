const mongoose = require("mongoose");
const moment = require("moment");
const SalesOrder = require("../../models/salesOrderModel");
const SalesExecutive = require("../../models/salesExecutiveModel");
const User = require("../../models/userModel");
const Product = require("../../models/productModel");
const { resolveProductPrice } = require("../../utils/productPricingHelper");
const Order = require("../../models/orderModel");
const Payment = require("../../models/paymentModel");
const generateOrderId = require("../../utils/generateOrderId");
const generateInvoiceNo = require("../../utils/generateInvoic");
const InventoryAdjustmentLog = require("../../models/inventoryAdjustmentLogModel");
const { checkAndNotifyLowStock } = require("../../utils/inventoryNotificationHelper");
const {
  ensureOrderInvoicePdf,
  ensurePaymentSlipPdf,
  getOrSeedCompanyConfig,
} = require("../../services/documentPdfStorageService");

/**
 * 1. GET ALL SALES ORDERS FOR ADMIN
 * Supports pagination, text search (order ID, customer name/phone/address, sales executive name),
 * date range filtering, and status filtering.
 * Route: GET /api/admin/sales-orders or /api/admin/orders/sales-orders
 */
const getAllSalesOrdersAdmin = async (req, res) => {
  try {
    const page = Math.max(1, parseInt(req.query.page, 10) || 1);
    const isExport = req.query.exportAll === "true" || req.query.isExport === "true";
    const requestedLimit = parseInt(req.query.limit, 10) || 10;
    const limit = isExport || requestedLimit > 100 ? Math.min(100000, requestedLimit) : Math.max(1, Math.min(100, requestedLimit));
    const skip = (page - 1) * limit;

    const search = typeof req.query.searchTitle === "string" 
      ? req.query.searchTitle.trim() 
      : (typeof req.query.search === "string" ? req.query.search.trim() : "");
    const status = typeof req.query.status === "string" ? req.query.status.trim() : "";
    const startDate = req.query.startDate;
    const endDate = req.query.endDate;
    const salesExecutiveId = req.query.salesExecutiveId;

    const query = {};

    // Filter by Status: All / Pending / Approved / Rejected
    if (status && status.toLowerCase() !== "all") {
      query.status = { $regex: new RegExp(`^${status}$`, "i") };
    }

    // Filter by Sales Executive ID
    if (salesExecutiveId && mongoose.Types.ObjectId.isValid(salesExecutiveId)) {
      query.salesExecutiveId = new mongoose.Types.ObjectId(salesExecutiveId);
    }

    // Date range filter
    if (startDate || endDate) {
      query.date = {};
      if (startDate) {
        query.date.$gte = moment(startDate).startOf("day").toDate();
      }
      if (endDate) {
        query.date.$lte = moment(endDate).endOf("day").toDate();
      }
    }

    // Text search filter
    if (search) {
      const cleanSearch = search.replace(/^#/, "");
      
      // Also look up sales executives matching name
      const matchingExecs = await SalesExecutive.find({
        $or: [
          { executiveName: { $regex: search, $options: "i" } },
          { phoneNumber: { $regex: search, $options: "i" } },
        ],
      }).select("_id");
      const execIds = matchingExecs.map((e) => e._id);

      // And customers matching search
      const matchingUsers = await User.find({
        $or: [
          { fullName: { $regex: search, $options: "i" } },
          { phone: { $regex: search, $options: "i" } },
          { userId: { $regex: search, $options: "i" } },
        ],
      }).select("_id");
      const userIds = matchingUsers.map((u) => u._id);

      query.$or = [
        { orderId: { $regex: cleanSearch, $options: "i" } },
        { "deliveryDetails.name": { $regex: search, $options: "i" } },
        { "deliveryDetails.phone": { $regex: search, $options: "i" } },
        { "deliveryDetails.address": { $regex: search, $options: "i" } },
        { salesExecutiveId: { $in: execIds } },
        { userId: { $in: userIds } },
      ];
    }

    const baseCountQuery = {};
    if (query.salesExecutiveId) baseCountQuery.salesExecutiveId = query.salesExecutiveId;
    if (query.date) baseCountQuery.date = query.date;
    if (query.$or) baseCountQuery.$or = query.$or;

    const [
      totalRecords,
      orders,
      totalAll,
      totalPending,
      totalApproved,
      totalRejected,
      summaryAgg,
    ] = await Promise.all([
      SalesOrder.countDocuments(query),
      SalesOrder.find(query)
        .sort({ date: (req.query.sortOrder === "asc" || req.query.sort === "asc") ? 1 : -1, createdAt: (req.query.sortOrder === "asc" || req.query.sort === "asc") ? 1 : -1 })
        .skip(skip)
        .limit(limit)
        .populate("userId", "fullName phone address userId image totalWithTaxOrdersPendingAmount totalWithoutTaxOrdersPendingAmount")
        .populate("salesExecutiveId", "executiveName phoneNumber email employeeId profileImage")
        .lean(),
      SalesOrder.countDocuments(baseCountQuery),
      SalesOrder.countDocuments({ ...baseCountQuery, status: { $regex: /^pending$/i } }),
      SalesOrder.countDocuments({ ...baseCountQuery, status: { $regex: /^approved$/i } }),
      SalesOrder.countDocuments({ ...baseCountQuery, status: { $regex: /^rejected$/i } }),
      SalesOrder.aggregate([
        { $match: query },
        {
          $group: {
            _id: null,
            totalAmountSum: { $sum: { $ifNull: ["$totalAmount", 0] } },
          },
        },
      ]),
    ]);

    const totalPages = Math.ceil(totalRecords / limit) || (totalRecords === 0 ? 0 : 1);

    const formattedOrders = orders.map((o) => {
      const customerName = o.deliveryDetails?.name || o.userId?.fullName || o.userId?.userId || "Customer";
      const customerPhone = o.deliveryDetails?.phone || o.userId?.phone || "";
      const customerAddress = o.deliveryDetails?.address || o.userId?.address || "";
      const executiveName = o.salesExecutiveId?.executiveName || "Sales Executive";
      const executivePhone = o.salesExecutiveId?.phoneNumber || "";

      return {
        _id: o._id,
        orderId: o.orderId,
        date: o.date || o.createdAt,
        status: o.status || "Pending",
        customer: {
          _id: o.userId?._id || null,
          name: customerName,
          phone: customerPhone,
          address: customerAddress,
          userId: o.userId?.userId || "",
          image: o.userId?.image || null,
          totalWithTaxOrdersPendingAmount: o.userId?.totalWithTaxOrdersPendingAmount || 0,
          totalWithoutTaxOrdersPendingAmount: o.userId?.totalWithoutTaxOrdersPendingAmount || 0,
        },
        salesExecutive: {
          _id: o.salesExecutiveId?._id || null,
          name: executiveName,
          phone: executivePhone,
          email: o.salesExecutiveId?.email || "",
          employeeId: o.salesExecutiveId?.employeeId || "",
          profileImage: o.salesExecutiveId?.profileImage || null,
        },
        products: o.products || [],
        itemCount: Array.isArray(o.products) ? o.products.length : 0,
        subTotal: o.subTotal || 0,
        discountPercentage: o.discountPercentage || 0,
        discountAmount: o.discountAmount || 0,
        deliveryCharge: o.deliveryCharge || 0,
        totalAmount: o.totalAmount || 0,
        paidAmount: o.paidAmount || 0,
        pendingAmount: o.pendingAmount || 0,
        taxType: o.taxType || "withTax",
        orderRemark: o.orderRemark || "",
        rejectionReason: o.rejectionReason || "",
        confirmedOrderId: o.confirmedOrderId || null,
        createdAt: o.createdAt,
      };
    });

    return res.status(200).json({
      success: true,
      message: "Sales orders retrieved successfully",
      total: totalRecords,
      totalPages: totalPages,
      currentPage: page,
      limit,
      counts: {
        all: totalAll,
        pending: totalPending,
        approved: totalApproved,
        rejected: totalRejected,
      },
      statusCounts: {
        all: totalAll,
        Pending: totalPending,
        Approved: totalApproved,
        Rejected: totalRejected,
      },
      summary: {
        totalOrders: totalRecords,
        totalAmount: summaryAgg[0]?.totalAmountSum || 0,
        pendingCount: totalPending,
        approvedCount: totalApproved,
        rejectedCount: totalRejected,
      },
      orders: formattedOrders,
      data: formattedOrders, // Support both shapes for UI flexibility
      pagination: {
        totalRecords,
        currentPage: page,
        totalPages,
        limit,
      },
    });
  } catch (error) {
    console.error("getAllSalesOrdersAdmin Error:", error);
    return res.status(500).json({
      success: false,
      message: "Server error while fetching sales orders",
      error: error.message,
    });
  }
};

/**
 * 2. GET SINGLE SALES ORDER BY ID FOR ADMIN
 * Route: GET /api/admin/sales-orders/:orderId
 */
const getSalesOrderByIdAdmin = async (req, res) => {
  try {
    const { orderId } = req.params;

    if (!orderId) {
      return res.status(400).json({
        success: false,
        message: "Order ID is required",
      });
    }

    const cleanId = orderId.toString().replace(/^#/, "").trim();

    const query = {
      $or: [
        { orderId: cleanId },
        { orderId: `#${cleanId}` },
      ],
    };

    if (mongoose.Types.ObjectId.isValid(cleanId)) {
      query.$or.push({ _id: new mongoose.Types.ObjectId(cleanId) });
    }

    const orderDoc = await SalesOrder.findOne(query)
      .populate("userId", "fullName phone address userId image email customerType totalWithTaxOrdersPendingAmount totalWithoutTaxOrdersPendingAmount")
      .populate("salesExecutiveId", "executiveName phoneNumber email employeeId profileImage")
      .populate("products.productId")
      .lean();

    if (!orderDoc) {
      return res.status(404).json({
        success: false,
        message: "Sales order not found",
      });
    }

    const customerName = orderDoc.deliveryDetails?.name || orderDoc.userId?.fullName || orderDoc.userId?.userId || "Customer";
    const customerPhone = orderDoc.deliveryDetails?.phone || orderDoc.userId?.phone || "";
    const customerAddress = orderDoc.deliveryDetails?.address || orderDoc.userId?.address || "";
    const customerEmail = orderDoc.deliveryDetails?.email || orderDoc.userId?.email || "";

    // Enrich products with productModel tax/withoutTax information if missing
    const enrichedProducts = (orderDoc.products || []).map((p) => {
      const productRef = p.productId && typeof p.productId === "object" ? p.productId : null;
      const unitAmount = Number(p.amount || 0);

      const totalWithTax = p.totalAmountWithTax !== undefined && p.totalAmountWithTax !== null && p.totalAmountWithTax > 0
        ? Number(p.totalAmountWithTax)
        : (productRef?.totalAmountWithTax !== undefined ? Number(productRef.totalAmountWithTax) : unitAmount);

      const totalWithOutTax = p.totalAmountWithOutTax !== undefined && p.totalAmountWithOutTax !== null && p.totalAmountWithOutTax > 0
        ? Number(p.totalAmountWithOutTax)
        : (productRef?.totalAmountWithOutTax !== undefined ? Number(productRef.totalAmountWithOutTax) : unitAmount);

      return {
        _id: p._id,
        productId: productRef?._id || p.productId,
        name: p.name || productRef?.name || "Product",
        quantity: p.quantity || 1,
        amount: unitAmount,
        productsTotalAmount: p.productsTotalAmount || Number((unitAmount * (p.quantity || 1)).toFixed(2)),
        image: Array.isArray(p.image) ? p.image : (p.image ? [p.image] : (productRef?.image || [])),
        category: p.category || productRef?.category || "",
        tax: p.tax !== undefined ? p.tax : (productRef?.tax || 0),
        discount: p.discount !== undefined ? p.discount : (productRef?.discount || 0),
        description: p.description || productRef?.description || "",
        totalAmountWithTax: totalWithTax,
        totalAmountWithOutTax: totalWithOutTax,
        withoutTax: p.withoutTax || false,
        remark: p.remark || "",
      };
    });

    const formattedOrder = {
      _id: orderDoc._id,
      orderId: orderDoc.orderId,
      date: orderDoc.date || orderDoc.createdAt,
      status: orderDoc.status || "Pending",
      subTotal: orderDoc.subTotal || 0,
      executiveLocation: orderDoc.executiveLocation || null,
      discountPercentage: orderDoc.discountPercentage || 0,
      discountAmount: orderDoc.discountAmount || 0,
      deliveryCharge: orderDoc.deliveryCharge || 0,
      totalAmount: orderDoc.totalAmount || 0,
      paidAmount: orderDoc.paidAmount || 0,
      pendingAmount: orderDoc.pendingAmount || 0,
      taxType: orderDoc.taxType || "withTax",
      paymentMode: orderDoc.paymentMode || "Cash",
      orderRemark: orderDoc.orderRemark || "",
      rejectionReason: orderDoc.rejectionReason || "",
      confirmedOrderId: orderDoc.confirmedOrderId || null,
      createdAt: orderDoc.createdAt,
      updatedAt: orderDoc.updatedAt,
      deliveryDetails: {
        name: customerName,
        phone: customerPhone,
        address: customerAddress,
        email: customerEmail,
      },
      customer: {
        _id: orderDoc.userId?._id || null,
        name: customerName,
        phone: customerPhone,
        address: customerAddress,
        email: customerEmail,
        userId: orderDoc.userId?.userId || "",
        image: orderDoc.userId?.image || null,
        customerType: orderDoc.userId?.customerType || "",
        totalWithTaxOrdersPendingAmount: orderDoc.userId?.totalWithTaxOrdersPendingAmount || 0,
        totalWithoutTaxOrdersPendingAmount: orderDoc.userId?.totalWithoutTaxOrdersPendingAmount || 0,
      },
      salesExecutive: {
        _id: orderDoc.salesExecutiveId?._id || null,
        name: orderDoc.salesExecutiveId?.executiveName || "Sales Executive",
        phone: orderDoc.salesExecutiveId?.phoneNumber || "",
        email: orderDoc.salesExecutiveId?.email || "",
        employeeId: orderDoc.salesExecutiveId?.employeeId || "",
        profileImage: orderDoc.salesExecutiveId?.profileImage || null,
      },
      products: enrichedProducts,
    };

    return res.status(200).json({
      success: true,
      message: "Sales order details retrieved successfully",
      order: formattedOrder,
      data: formattedOrder,
    });
  } catch (error) {
    console.error("getSalesOrderByIdAdmin Error:", error);
    return res.status(500).json({
      success: false,
      message: "Server error while fetching sales order details",
      error: error.message,
    });
  }
};

/**
 * 3. CONFIRM (APPROVE OR REJECT) SALES ORDER FOR ADMIN
 * Follows the identical workflow to App Order approval / rejection:
 * - Allows adjusting tax type (withTax / withoutTax), delivery charge, paid amount, remark, payment mode
 * - Updates product stock
 * - Creates confirmed Order in main Order collection
 * - Creates Payment record if paidAmount > 0
 * - Adjusts customer pending amount (reverts preliminary pending amount and updates with final pending balance)
 * Route: PUT /api/admin/sales-orders/confirmOrder/:salesOrderId
 */
const confirmSalesOrderAdmin = async (req, res) => {
  try {
    const { salesOrderId } = req.params;
    const { status, withoutTax, deliveryCharge, paidAmount, orderRemark, paymentMode, rejectionReason } = req.body;

    if (!salesOrderId) {
      return res.status(400).json({
        success: false,
        message: "salesOrderId is required",
      });
    }

    const cleanId = salesOrderId.toString().replace(/^#/, "").trim();

    const query = {
      $or: [
        { orderId: cleanId },
        { orderId: `#${cleanId}` },
      ],
    };

    if (mongoose.Types.ObjectId.isValid(cleanId)) {
      query.$or.push({ _id: new mongoose.Types.ObjectId(cleanId) });
    }

    const salesOrder = await SalesOrder.findOne(query);

    if (!salesOrder) {
      return res.status(404).json({
        success: false,
        message: "Sales order not found",
      });
    }

    if (!status) {
      return res.status(400).json({
        success: false,
        message: "Status is required",
      });
    }

    const normalizedStatus = String(status).toLowerCase().trim();
    if (!["approved", "rejected"].includes(normalizedStatus)) {
      return res.status(400).json({
        success: false,
        message: "Invalid status. Must be 'approved' or 'rejected'",
      });
    }

    const customer = await User.findById(salesOrder.userId);
    if (!customer) {
      return res.status(404).json({
        success: false,
        message: "Customer associated with this order not found",
      });
    }

    // Preliminary pending balance added when sales executive placed the order
    const initialSalesPending = Number(salesOrder.totalAmount || salesOrder.pendingAmount || 0);

    if (normalizedStatus === "approved") {
      if (salesOrder.status === "Approved") {
        return res.status(400).json({
          success: false,
          message: "Order already approved",
        });
      }

      // PRE-VALIDATE STOCK: Block approval if requested quantity exceeds available stock
      for (const item of (salesOrder.products || [])) {
        const qty = Number(item.quantity) || 1;
        if (item.productId) {
          const pDoc = await Product.findById(item.productId);
          if (!pDoc) {
            return res.status(404).json({
              success: false,
              message: `Product '${item.name || item.productId}' not found in catalog`,
            });
          }
          if (Number(pDoc.stock || 0) < qty) {
            return res.status(400).json({
              success: false,
              message: `Cannot approve order #${salesOrder.orderId}. Insufficient stock for '${pDoc.name}'. Available: ${pDoc.stock || 0}, Requested: ${qty}`,
            });
          }
        }
      }

      const isWithoutTax = Boolean(withoutTax);
      const targetTaxType = isWithoutTax ? "withoutTax" : "withTax";

      const customerName = salesOrder.deliveryDetails?.name || customer.fullName || customer.userId || "Customer";
      let rawPhone = salesOrder.deliveryDetails?.phone || customer.phone || "";
      let cleanPhone = String(rawPhone).replace(/\D/g, "");
      if (cleanPhone.length > 10) cleanPhone = cleanPhone.slice(-10);
      if (cleanPhone.length !== 10) cleanPhone = "9999999999";
      const customerPhone = cleanPhone;
      const customerAddress = salesOrder.deliveryDetails?.address || customer.address || "";
      const customerEmail = salesOrder.deliveryDetails?.email || customer.email || "";

      const finalDeliveryDetails = {
        name: customerName,
        phone: customerPhone,
        address: customerAddress,
        email: customerEmail,
      };

      // Recalculate products according to tax selection
      let calculatedTotalProductsAmount = 0;
      const updatedProducts = [];

      for (const item of (salesOrder.products || [])) {
        const qty = Number(item.quantity) || 1;
        let unitAmount = 0;

        // Fetch productDoc to get exact withoutTax / withTax amount if needed
        let productDoc = null;
        if (item.productId) {
          productDoc = await Product.findById(item.productId);
        }

        const resolved = productDoc
          ? resolveProductPrice(productDoc, customer.customerType, isWithoutTax ? "withoutTax" : "withTax")
          : null;

        if (isWithoutTax) {
          unitAmount = resolved
            ? resolved.amount
            : (item.totalAmountWithOutTax !== undefined && item.totalAmountWithOutTax !== null && item.totalAmountWithOutTax > 0
              ? Number(item.totalAmountWithOutTax)
              : (productDoc?.totalAmountWithOutTax !== undefined && productDoc.totalAmountWithOutTax !== null
                ? Number(productDoc.totalAmountWithOutTax)
                : Number(item.amount || 0)));
        } else {
          unitAmount = resolved
            ? resolved.amount
            : (item.totalAmountWithTax !== undefined && item.totalAmountWithTax !== null && item.totalAmountWithTax > 0
              ? Number(item.totalAmountWithTax)
              : (productDoc?.totalAmountWithTax !== undefined && productDoc.totalAmountWithTax !== null
                ? Number(productDoc.totalAmountWithTax)
                : Number(item.amount || 0)));
        }

        const productTotal = Number((unitAmount * qty).toFixed(2));
        calculatedTotalProductsAmount += productTotal;

        updatedProducts.push({
          productId: item.productId,
          quantity: qty,
          name: item.name,
          amount: unitAmount,
          productsTotalAmount: productTotal,
          tax: item.tax || 0,
          category: item.category || null,
          description: item.description || "",
          image: Array.isArray(item.image) ? item.image : (item.image ? [item.image] : []),
          discount: item.discount || 0,
          totalAmountWithTax: item.totalAmountWithTax !== undefined ? item.totalAmountWithTax : unitAmount,
          totalAmountWithOutTax: item.totalAmountWithOutTax !== undefined ? item.totalAmountWithOutTax : unitAmount,
          withoutTax: isWithoutTax,
          remark: item.remark || "",
        });

        // Deduct inventory safely, log adjustment & trigger low stock check
        if (item.productId) {
          try {
            const pDoc = await Product.findById(item.productId);
            if (pDoc) {
              const prevStock = Number(pDoc.stock || 0);
              const newStock = Math.max(0, prevStock - qty);
              pDoc.stock = newStock;
              if (pDoc.totalQuantity !== undefined) {
                pDoc.totalQuantity = Math.max(0, Number(pDoc.totalQuantity || 0) - qty);
              }
              await pDoc.save();

              try {
                await InventoryAdjustmentLog.create({
                  productId: pDoc._id,
                  productName: pDoc.name,
                  correctionType: "Stock Out",
                  actionType: "reduction",
                  quantity: qty,
                  previousStock: prevStock,
                  newStock: newStock,
                  previousDamagedStock: Number(pDoc.damagedStock || 0),
                  newDamagedStock: Number(pDoc.damagedStock || 0),
                  remarks: `Sales Executive Order Approved #${salesOrder.orderId} (Executive: ${salesOrder.salesExecutiveId?.executiveName || "Sales Executive"})`,
                  adjustedByName: req.admin?.userName || "Admin (Sales Order Approval)",
                });
              } catch (logErr) {
                console.error("Error creating adjustment log in confirmSalesOrderAdmin:", logErr);
              }

              try {
                await checkAndNotifyLowStock(pDoc);
              } catch (notifErr) {
                console.error("Error in checkAndNotifyLowStock in confirmSalesOrderAdmin:", notifErr);
              }
            }
          } catch (deductErr) {
            console.error("Error deducting stock in confirmSalesOrderAdmin:", deductErr);
          }
        }
      }

      const finalDeliveryCharge = deliveryCharge !== undefined && deliveryCharge !== null
        ? Number(Number(deliveryCharge).toFixed(2))
        : Number((salesOrder.deliveryCharge || 0).toFixed(2));

      const finalTotalProductsAmount = Number(calculatedTotalProductsAmount.toFixed(2));
      const finalTotalAmount = Number((finalTotalProductsAmount + finalDeliveryCharge).toFixed(2));

      const finalPaidAmount = paidAmount !== undefined && paidAmount !== null
        ? Number(Number(paidAmount).toFixed(2))
        : Number((salesOrder.paidAmount || 0).toFixed(2));

      if (finalPaidAmount > finalTotalAmount) {
        return res.status(400).json({
          success: false,
          message: "Paid amount cannot be greater than total order amount",
        });
      }

      const finalPendingAmount = Number(Math.max(0, finalTotalAmount - finalPaidAmount).toFixed(2));
      const finalOrderRemark = orderRemark !== undefined 
        ? String(orderRemark).trim() 
        : (salesOrder.orderRemark || "");
      const finalPaymentMode = paymentMode || salesOrder.paymentMode || (finalPaidAmount > 0 ? "Cash" : "Cash");

      // Generate confirmed order ID & Invoice number
      const confirmedOrderId = await generateOrderId();
      const invoiceNo = await generateInvoiceNo();

      // Create new confirmed Order record in the main orders collection
      const newOrder = new Order({
        userId: salesOrder.userId,
        orderId: confirmedOrderId,
        date: salesOrder.date || new Date(),
        products: updatedProducts,
        deliveryDetails: finalDeliveryDetails,
        totalProductsAmount: finalTotalProductsAmount,
        deliveryCharge: finalDeliveryCharge,
        totalAmount: finalTotalAmount,
        paidAmount: finalPaidAmount,
        pendingAmount: finalPendingAmount,
        status: "Approved",
        orderCreatedBy: "salesExecutive",
        invoiceNo,
        payments: finalPaidAmount > 0 ? [{ amount: finalPaidAmount, date: new Date() }] : [],
        orderRemark: finalOrderRemark,
        taxType: targetTaxType,
      });

      const savedOrder = await newOrder.save();

      // If customer paid something, record a Payment record
      let savedPayment = null;
      if (finalPaidAmount > 0) {
        const payment = new Payment({
          customerName: customerName,
          phoneNumber: customerPhone,
          address: customerAddress,
          paymentAmount: finalPaidAmount,
          orderId: savedOrder.orderId,
          ordersPendingAmount: finalTotalAmount,
          taxType: targetTaxType,
          remark: finalOrderRemark,
          date: savedOrder.date ? new Date(savedOrder.date) : new Date(),
          paymentMode: finalPaymentMode,
        });
        savedPayment = await payment.save();
      }

      // Non-blocking auto-generation of Invoice PDF & Payment Slip PDF according to config
      try {
        const cfg = await getOrSeedCompanyConfig();
        if (cfg?.paymentSlipConfig?.autoGenerateInvoiceOnOrderApproval !== false) {
          await ensureOrderInvoicePdf(savedOrder._id);
        }
        if (savedPayment && cfg?.paymentSlipConfig?.autoGenerateOnApproval !== false) {
          await ensurePaymentSlipPdf(savedPayment._id);
        }
      } catch (pdfErr) {
        console.warn("Sales order auto PDF generation skipped:", pdfErr.message);
      }

      // Update SalesOrder record
      salesOrder.status = "Approved";
      salesOrder.products = updatedProducts;
      salesOrder.totalAmount = finalTotalAmount;
      salesOrder.paidAmount = finalPaidAmount;
      salesOrder.pendingAmount = finalPendingAmount;
      salesOrder.deliveryCharge = finalDeliveryCharge;
      salesOrder.taxType = targetTaxType;
      salesOrder.paymentMode = finalPaymentMode;
      salesOrder.orderRemark = finalOrderRemark;
      salesOrder.confirmedOrderId = savedOrder._id;
      await salesOrder.save();

      // Adjust customer balance:
      // 1. Revert initial preliminary pending amount that was added upon order creation (which was withTax)
      customer.totalWithTaxOrdersPendingAmount = Math.max(
        0,
        Number(((customer.totalWithTaxOrdersPendingAmount || 0) - initialSalesPending).toFixed(2))
      );

      // 2. Add final pending balance to appropriate tax balance
      if (targetTaxType === "withTax") {
        customer.totalWithTaxOrdersPendingAmount = Number(
          ((customer.totalWithTaxOrdersPendingAmount || 0) + finalPendingAmount).toFixed(2)
        );
      } else if (targetTaxType === "withoutTax") {
        customer.totalWithoutTaxOrdersPendingAmount = Number(
          ((customer.totalWithoutTaxOrdersPendingAmount || 0) + finalPendingAmount).toFixed(2)
        );
      }
      await customer.save();

      return res.status(200).json({
        success: true,
        message: "Sales order approved successfully",
        order: savedOrder,
        salesOrder,
      });
    } else if (normalizedStatus === "rejected") {
      // Revert initial pending amount from customer
      customer.totalWithTaxOrdersPendingAmount = Math.max(
        0,
        Number(((customer.totalWithTaxOrdersPendingAmount || 0) - initialSalesPending).toFixed(2))
      );
      await customer.save();

      // Update sales order status
      salesOrder.status = "Rejected";
      if (rejectionReason) {
        salesOrder.rejectionReason = String(rejectionReason).trim();
      }
      await salesOrder.save();

      return res.status(200).json({
        success: true,
        message: "Sales order rejected successfully",
        order: salesOrder,
        salesOrder,
      });
    }
  } catch (error) {
    console.error("confirmSalesOrderAdmin Error:", error);
    return res.status(500).json({
      success: false,
      message: "Server error while processing sales order confirmation",
      error: error.message,
    });
  }
};

/**
 * 4. DELETE SALES ORDER FOR ADMIN
 * Route: DELETE /api/admin/sales-orders/:salesOrderId
 */
const deleteSalesOrderAdmin = async (req, res) => {
  try {
    const { salesOrderId } = req.params;

    if (!salesOrderId) {
      return res.status(400).json({
        success: false,
        message: "salesOrderId is required",
      });
    }

    const cleanId = salesOrderId.toString().replace(/^#/, "").trim();

    const query = {
      $or: [
        { orderId: cleanId },
        { orderId: `#${cleanId}` },
      ],
    };

    if (mongoose.Types.ObjectId.isValid(cleanId)) {
      query.$or.push({ _id: new mongoose.Types.ObjectId(cleanId) });
    }

    const salesOrder = await SalesOrder.findOne(query);

    if (!salesOrder) {
      return res.status(404).json({
        success: false,
        message: "Sales order not found",
      });
    }

    // If order was Pending, revert the pending balance from customer
    if (salesOrder.status === "Pending") {
      const initialSalesPending = Number(salesOrder.totalAmount || salesOrder.pendingAmount || 0);
      const customer = await User.findById(salesOrder.userId);
      if (customer && initialSalesPending > 0) {
        customer.totalWithTaxOrdersPendingAmount = Math.max(
          0,
          Number(((customer.totalWithTaxOrdersPendingAmount || 0) - initialSalesPending).toFixed(2))
        );
        await customer.save();
      }
    }

    await SalesOrder.findByIdAndDelete(salesOrder._id);

    return res.status(200).json({
      success: true,
      message: "Sales order deleted successfully",
    });
  } catch (error) {
    console.error("deleteSalesOrderAdmin Error:", error);
    return res.status(500).json({
      success: false,
      message: "Server error while deleting sales order",
      error: error.message,
    });
  }
};

module.exports = {
  getAllSalesOrdersAdmin,
  getSalesOrderByIdAdmin,
  confirmSalesOrderAdmin,
  deleteSalesOrderAdmin,
};
