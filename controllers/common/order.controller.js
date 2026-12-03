const { buildInvoicePdf } = require("../../services/invoicePdfService");
const { buildCustomerStatementPdf } = require("../../services/customerStatementPdfService");
const { buildPaymentSlipPdf } = require("../../services/paymentSlipPdfService");
const {
  ensurePaymentSlipPdf,
  getPaymentSlipEditableDetails,
  ensureOrderInvoicePdf,
  getOrSeedCompanyConfig,
  isOrderEligibleForInvoice,
  isPaymentEligibleForSlip,
} = require("../../services/documentPdfStorageService");

const maybeAutoGenerateOrderInvoicePdf = async (orderId) => {
  try {
    if (!orderId || mongoose.connection?.readyState !== 1) return null;
    const cfg = await getOrSeedCompanyConfig();
    if (cfg?.paymentSlipConfig?.autoGenerateInvoiceOnOrderApproval === false) return null;
    return await ensureOrderInvoicePdf(orderId);
  } catch (err) {
    console.warn("Auto-generate order invoice PDF skipped:", err.message);
    return null;
  }
};

const maybeAutoGeneratePaymentSlipPdf = async (paymentId) => {
  try {
    if (!paymentId || mongoose.connection?.readyState !== 1) return null;
    const cfg = await getOrSeedCompanyConfig();
    if (cfg?.paymentSlipConfig?.autoGenerateOnApproval === false) return null;
    return await ensurePaymentSlipPdf(paymentId);
  } catch (err) {
    console.warn("Auto-generate payment slip PDF skipped:", err.message);
    return null;
  }
};

const buildPaymentSlipMeta = (paymentDoc) => {
  const eligibility = isPaymentEligibleForSlip(paymentDoc);
  const slipEligible = eligibility.ok;
  const idStr = paymentDoc?._id ? paymentDoc._id.toString() : "";
  return {
    receiptNo: paymentDoc?.receiptNo || null,
    hasPaymentSlip: slipEligible,
    paymentSlipEligible: slipEligible,
    paymentSlipGenerated: Boolean(paymentDoc?.paymentSlipUrl),
    paymentSlipUrl: slipEligible ? paymentDoc?.paymentSlipUrl || null : null,
    paymentSlipViewUrl: slipEligible && idStr ? `/api/user/orders/payment-slip/${idStr}?download=false` : null,
    paymentSlipDownloadUrl: slipEligible && idStr ? `/api/user/orders/payment-slip/${idStr}?download=true` : null,
  };
};
const Product = require("../../models/productModel");
const { resolveProductPrice, formatIndianCurrency, formatTwoDecimalString } = require("../../utils/productPricingHelper");
const Order = require("../../models/orderModel");
const Payment = require("../../models/paymentModel");
const SupplierOrder = require("../../models/supplierOrderModel");

const { default: mongoose } = require("mongoose");
const User = require("../../models/userModel");
const DummyOrder = require("../../models/dummyOrder");
const adminNotification = require("../../models/adminNotificationModel");
const { createNotificationForAdmin } = require("../../utils/socketHandler");
const getDateByName = require("../../utils/getDateByName");
const generateInvoiceNo = require("../../utils/generateInvoic");
const generateOrderId = require("../../utils/generateOrderId");
const Cart = require("../../models/cartModel");
const SalesOrder = require("../../models/salesOrderModel");
const ReferralPoints = require("../../models/refferalpointsModel");
const Referral = require("../../models/referralModel");
const InventoryAdjustmentLog = require("../../models/inventoryAdjustmentLogModel");
const { checkAndNotifyLowStock } = require("../../utils/inventoryNotificationHelper");
const CompanyInvoiceConfig = require("../../models/companyInvoiceConfigModel");
const { DEFAULT_CONFIG } = require("../admin/companyInvoiceConfig.controller");



const createOrder = async (req, res) => {
  try {
    const { userId, date, products, deliveryDetails, paidAmount = 0, deliveryCharge = 0, totalAmount, totalPrice, orderRemark, address } = req.body;

    // Validate required fields
    if (!userId) {
      return res.status(400).json({
        message: "userId is required",
        success: false,
      });
    }

    if (!products || !Array.isArray(products) || products.length === 0) {
      return res.status(400).json({
        message: "products is required and should be a non-empty array",
        success: false,
      });
    }

    if (paidAmount < 0) {
      return res.status(400).json({
        message: "paidAmount should be a non-negative number",
        success: false,
      });
    }

    // Resolve user by ObjectId, userId, or phone
    let userExists = null;
    const cleanUserId = String(userId).trim();
    if (mongoose.Types.ObjectId.isValid(cleanUserId)) {
      userExists = await User.findById(cleanUserId);
    }
    if (!userExists) {
      userExists = await User.findOne({ userId: cleanUserId });
    }
    if (!userExists) {
      userExists = await User.findOne({ phone: cleanUserId });
    }

    if (!userExists) {
      return res.status(404).json({
        message: "User not found",
        success: false,
      });
    }

    const resolvedUserId = userExists._id;

    // Blocked user cannot place orders
    if (userExists.isBlock) {
      return res.status(400).json({
        message: "User is blocked",
        success: false,
      });
    }

    // Validate delivery details email if provided
    if (deliveryDetails && deliveryDetails.email) {
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(deliveryDetails.email)) {
        return res.status(400).json({
          message: "Invalid email format in deliveryDetails",
          success: false,
        });
      }
    }

    // Fetch delivery details from user or req.body if not provided in deliveryDetails object
    const finalDeliveryDetails = {
      name: deliveryDetails?.name || req.body.name || req.body.fullName || userExists.fullName || userExists.userId || "Customer",
      phone: deliveryDetails?.phone || req.body.phone || userExists.phone || "",
      address: deliveryDetails?.address || (typeof address === "string" ? address : "") || userExists.address || "",
      email: deliveryDetails?.email || req.body.email || userExists.email || "",
    };

    // Calculate total amount and prepare items array
    let calculateTotalProductsAmount = 0;
    const items = [];
    const taxTypeForPayment = req.body.taxType || "withTax";

    const requestedQtyByProduct = new Map();
    const productDetailsMap = new Map();

    for (const product of products) {
      const { productId, quantity } = product;

      if (!productId || quantity === undefined || quantity === null) {
        return res.status(400).json({
          message: "productId and quantity are required for each product",
          success: false,
        });
      }

      if (!mongoose.Types.ObjectId.isValid(productId)) {
        return res.status(400).json({
          message: `Invalid productId: ${productId}`,
          success: false,
        });
      }

      const parsedQuantity = parseInt(quantity);
      if (isNaN(parsedQuantity) || parsedQuantity <= 0) {
        return res.status(400).json({
          message: `Invalid quantity for product: ${productId}`,
          success: false,
        });
      }

      let productDetails = productDetailsMap.get(String(productId));
      if (!productDetails) {
        productDetails = await Product.findById(productId);
        if (!productDetails) {
          return res.status(404).json({
            message: `Product with ID ${productId} not found`,
            success: false,
          });
        }
        productDetailsMap.set(String(productId), productDetails);
      }

      if (productDetails.isVisible === false) {
        return res.status(400).json({
          message: `Product '${productDetails.name}' is currently unavailable`,
          success: false,
        });
      }

      const prevRequested = requestedQtyByProduct.get(String(productId)) || 0;
      const totalRequested = prevRequested + parsedQuantity;
      requestedQtyByProduct.set(String(productId), totalRequested);

      const availableStock = Number(productDetails.stock || 0);
      if (availableStock <= 0) {
        return res.status(400).json({
          message: `Product '${productDetails.name}' is out of stock (0 available). Please add stock first.`,
          success: false,
        });
      }
      if (availableStock < totalRequested) {
        return res.status(400).json({
          message: `Insufficient stock for '${productDetails.name}'. Available: ${availableStock}, Requested: ${totalRequested}. Please add stock first.`,
          success: false,
        });
      }
    }

    for (const product of products) {
      const { productId, quantity, amount, productsTotalAmount, remark } = product;
      const parsedQuantity = parseInt(quantity);
      const productDetails = productDetailsMap.get(String(productId));

      // Resolve product price: dynamically resolve according to customer's account type (Wholesaler vs Retailer)
      const customerType = (userExists && userExists.customerType && String(userExists.customerType).trim()) || "retailer";
      const resolved = resolveProductPrice(productDetails, customerType, "withTax");
      const unitAmount = Number(resolved.amount || resolved.totalAmountWithTax || productDetails.totalAmountWithTax || productDetails.price || 0);

      const itemTotalAmount = productsTotalAmount !== undefined && productsTotalAmount !== null && !isNaN(Number(productsTotalAmount))
        ? Number(productsTotalAmount)
        : Number((unitAmount * parsedQuantity).toFixed(2));

      calculateTotalProductsAmount += itemTotalAmount;

      // Add comprehensive product details to the items array
      items.push({
        productId,
        name: productDetails.name || "",
        amount: unitAmount,
        quantity: parsedQuantity,
        productsTotalAmount: itemTotalAmount,
        remark: remark || product.remark || "",
        total: itemTotalAmount,
        points: productDetails.points || 0,
        discount: productDetails.discount || 0,
        tax: productDetails.tax || 0,
        model: productDetails.model || null,
        category: productDetails.category || null,
        description: productDetails.description || "",
        image: Array.isArray(productDetails.image) ? productDetails.image : (productDetails.image ? [productDetails.image] : []),
        totalAmountWithTax: resolved.totalAmountWithTax || unitAmount,
        totalAmountWithOutTax: resolved.totalAmountWithOutTax || unitAmount,
        deliveryCharge: productDetails.deliveryCharge || 0,
        withoutTax: false, // Always false for user orders
      });
    }

    const roundedDeliveryCharge = Number((Number(deliveryCharge) || 0).toFixed(2));
    const roundedTotalProductsAmount = Number(calculateTotalProductsAmount.toFixed(2));

    // Resolve final total amount
    let rawTotal = totalAmount !== undefined && totalAmount !== null ? Number(totalAmount) : (totalPrice !== undefined && totalPrice !== null ? Number(totalPrice) : null);
    if (rawTotal === null || isNaN(rawTotal) || rawTotal < 0) {
      rawTotal = roundedTotalProductsAmount + roundedDeliveryCharge;
    }
    const roundedTotalAmount = Number(rawTotal.toFixed(2));

    const roundedPaidAmount = Number((Number(paidAmount) || 0).toFixed(2));

    // Validate paid amount
    if (roundedPaidAmount > roundedTotalAmount) {
      return res.status(400).json({
        message: "Paid amount cannot be greater than total amount",
        success: false,
      });
    }

    const roundedPendingAmount = Number(Math.max(0, roundedTotalAmount - roundedPaidAmount).toFixed(2));

    const dummyOrder = new DummyOrder({
      userId: resolvedUserId,
      date: date ? new Date(date) : new Date(),
      products: items,
      deliveryDetails: finalDeliveryDetails,
      status: "pending",
      totalProductsAmount: roundedTotalProductsAmount,
      totalAmount: roundedTotalAmount,
      paidAmount: roundedPaidAmount,
      pendingAmount: roundedPendingAmount,
      deliveryCharge: roundedDeliveryCharge,
      orderCreatedBy: "user",
      orderRemark: orderRemark || req.body.orderRemark || "",
      taxType: taxTypeForPayment,
      ...(req.body.paymentMode && { paymentMode: req.body.paymentMode }),
    });

    // Add initial payment if paidAmount > 0
    if (roundedPaidAmount > 0) {
      dummyOrder.payments.push({
        amount: roundedPaidAmount,
        date: new Date(),
      });
    }

    // Save the order
    const savedOrder = await dummyOrder.save();

    // Create and trigger Real-Time Admin Notification for newly placed App Order
    try {
      const notifProducts = items.map((p) => ({
        productId: p.productId,
        name: p.name,
        quantity: p.quantity,
        price: p.amount || 0,
      }));
      const notifTotalQuantity = items.reduce((sum, p) => sum + (p.quantity || 0), 0);

      const notification = new adminNotification({
        orderId: savedOrder._id,
        dummyOrderId: savedOrder.dummyOrderId || savedOrder._id.toString(),
        customerName: userExists?.fullName || finalDeliveryDetails?.name || "Customer",
        customerPhone: userExists?.phone || finalDeliveryDetails?.phone || "",
        orderType: "appOrder",
        products: notifProducts,
        totalPrice: roundedTotalAmount,
        totalQuantity: notifTotalQuantity,
        isRead: false,
      });
      await notification.save();
      createNotificationForAdmin(notification);
    } catch (notifErr) {
      console.error("Error creating real-time admin notification in createOrder:", notifErr);
    }

    // Update user's cart (clear user's cart after placing order)
    await Cart.findOneAndDelete({ userId: resolvedUserId });

    // Update user's total pending amount
    if (taxTypeForPayment === "withTax") {
      userExists.totalWithTaxOrdersPendingAmount = (userExists.totalWithTaxOrdersPendingAmount || 0) + roundedPendingAmount;
    } else if (taxTypeForPayment === "withoutTax") {
      userExists.totalWithoutTaxOrdersPendingAmount = (userExists.totalWithoutTaxOrdersPendingAmount || 0) + roundedPendingAmount;
    }
    await userExists.save();

    // If payment was made, fetch and format payment history
    let paymentHistory = null;
    if (roundedPaidAmount > 0) {
      const payments = await Payment.find({
        phoneNumber: userExists.phone,
        taxType: "withTax",
      })
        .sort({ date: -1 })
        .limit(10);

      paymentHistory = payments.map((payment) => {
        let balanceAfterPayment = userExists.totalWithTaxOrdersPendingAmount;
        const paymentIndex = payments.findIndex((p) => p._id.toString() === payment._id.toString());
        for (let i = 0; i < paymentIndex; i++) {
          balanceAfterPayment += payments[i].paymentAmount;
        }

        return {
          date: payment.date,
          paymentAmount: payment.paymentAmount,
          paymentMode: payment.paymentMode,
          balanceAfterPayment: balanceAfterPayment,
          newOrderPendingAmount: balanceAfterPayment,
        };
      });
    }

    const resultTotalPendingAmount = userExists.totalWithTaxOrdersPendingAmount;

    return res.status(201).json({
      message: "Order placed successfully",
      order: savedOrder,
      paymentHistory: paymentHistory
        ? {
            userName: userExists.fullName,
            payments: paymentHistory,
            totalPendingAmount: resultTotalPendingAmount,
          }
        : null,
      success: true,
    });
  } catch (error) {
    console.error("Error in createOrder:", error);
    return res.status(500).json({
      message: "Internal server error",
      error: error.message,
      success: false,
    });
  }
};
const confirmOrder = async (req, res) => {
  try {
    const { status, withoutTax, deliveryCharge, paidAmount, orderRemark, paymentMode } = req.body;
    const { dummyOrderId } = req.params;

    if (!dummyOrderId) {
      return res.status(400).json({
        message: "dummyOrderId is required",
        success: false,
      });
    }

    if (!mongoose.Types.ObjectId.isValid(dummyOrderId)) {
      return res.status(400).json({
        message: "Invalid dummyOrderId",
        success: false,
      });
    }

    const newdummyOrder = await DummyOrder.findById(dummyOrderId);

    if (!newdummyOrder) {
      return res.status(404).json({
        message: "dummyOrder not found",
        success: false,
      });
    }

    if (!status) {
      return res.status(400).json({
        message: "Status is required",
        success: false,
      });
    }

    const normalizedStatus = String(status).toLowerCase().trim();
    if (!["rejected", "approved"].includes(normalizedStatus)) {
      return res.status(400).json({
        message: "Invalid status",
        success: false,
      });
    }

    const userExists = await User.findById(newdummyOrder.userId);
    if (!userExists) {
      return res.status(404).json({
        message: "User not found",
        success: false,
      });
    }

    // Previous pending amount added during dummyOrder creation
    const dummyInitialPending = Number(newdummyOrder.pendingAmount || 0);
    const dummyInitialTaxType = newdummyOrder.taxType || "withTax";

    if (normalizedStatus === "approved") {
      if (newdummyOrder.status === "approved" || newdummyOrder.status === "Approved") {
        return res.status(400).json({
          message: "Order already approved",
          success: false,
        });
      }

      // PRE-VALIDATE STOCK: Block approval if requested quantity exceeds available inventory
      for (const item of (newdummyOrder.products || [])) {
        const qty = Number(item.quantity) || 1;
        if (item.productId) {
          const productDoc = await Product.findById(item.productId);
          if (!productDoc) {
            return res.status(404).json({
              success: false,
              message: `Product '${item.name || item.productId}' not found in catalog`,
            });
          }
          if (Number(productDoc.stock || 0) < qty) {
            return res.status(400).json({
              success: false,
              message: `Cannot approve order #${newdummyOrder.dummyOrderId || newdummyOrder._id}. Insufficient stock for '${productDoc.name}'. Available: ${productDoc.stock || 0}, Requested: ${qty}`,
            });
          }
        }
      }

      const isWithoutTax = Boolean(withoutTax);
      const targetTaxType = isWithoutTax ? "withoutTax" : "withTax";

      const customerName = newdummyOrder.deliveryDetails?.name || userExists?.fullName || userExists?.userId || "Customer";
      let rawPhone = newdummyOrder.deliveryDetails?.phone || userExists?.phone || "";
      let cleanPhone = String(rawPhone).replace(/\D/g, "");
      if (cleanPhone.length > 10) cleanPhone = cleanPhone.slice(-10);
      if (cleanPhone.length !== 10) cleanPhone = "9999999999";
      const customerPhone = cleanPhone;
      const customerAddress = newdummyOrder.deliveryDetails?.address || userExists?.address || "";
      const customerEmail = newdummyOrder.deliveryDetails?.email || userExists?.email || "";

      const finalDeliveryDetails = {
        name: customerName,
        phone: customerPhone,
        address: customerAddress,
        email: customerEmail,
      };

      // Recalculate products based on withoutTax selection
      let calculatedTotalProductsAmount = 0;
      const updatedProducts = [];

      for (const item of (newdummyOrder.products || [])) {
        const qty = Number(item.quantity) || 1;
        let unitAmount = 0;
        if (isWithoutTax) {
          unitAmount = item.totalAmountWithOutTax !== undefined && item.totalAmountWithOutTax !== null
            ? Number(item.totalAmountWithOutTax)
            : Number(item.amount || 0);
        } else {
          unitAmount = item.totalAmountWithTax !== undefined && item.totalAmountWithTax !== null
            ? Number(item.totalAmountWithTax)
            : Number(item.amount || 0);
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
          model: item.model || null,
          category: item.category || null,
          description: item.description || "",
          image: Array.isArray(item.image) ? item.image : (item.image ? [item.image] : []),
          discount: item.discount || 0,
          totalAmountWithTax: item.totalAmountWithTax !== undefined ? item.totalAmountWithTax : unitAmount,
          totalAmountWithOutTax: item.totalAmountWithOutTax !== undefined ? item.totalAmountWithOutTax : unitAmount,
          deliveryCharge: item.deliveryCharge || 0,
          points: item.points || 0,
          withoutTax: isWithoutTax,
          remark: item.remark || "",
        });
      }

      const finalDeliveryCharge = deliveryCharge !== undefined && deliveryCharge !== null
        ? Number(Number(deliveryCharge).toFixed(2))
        : Number((newdummyOrder.deliveryCharge || 0).toFixed(2));

      const finalTotalProductsAmount = Number(calculatedTotalProductsAmount.toFixed(2));
      const finalTotalAmount = Number((finalTotalProductsAmount + finalDeliveryCharge).toFixed(2));

      const finalPaidAmount = paidAmount !== undefined && paidAmount !== null
        ? Number(Number(paidAmount).toFixed(2))
        : Number((newdummyOrder.paidAmount || 0).toFixed(2));

      if (finalPaidAmount > finalTotalAmount) {
        return res.status(400).json({
          message: "Paid amount cannot be greater than total amount",
          success: false,
        });
      }

      const finalPendingAmount = Number(Math.max(0, finalTotalAmount - finalPaidAmount).toFixed(2));
      const fallbackNote = (newdummyOrder.note && newdummyOrder.note !== "exact delivery charge will decide by admin") ? newdummyOrder.note : "";
      const finalOrderRemark = orderRemark !== undefined ? String(orderRemark).trim() : (newdummyOrder.orderRemark || fallbackNote || "");
      const finalPaymentMode = paymentMode || newdummyOrder.paymentMode || (finalPaidAmount > 0 ? "Cash" : undefined);

      const orderId = await generateOrderId();
      const invoiceNo = await generateInvoiceNo();

      const newOrder = new Order({
        userId: newdummyOrder.userId,
        orderId,
        date: newdummyOrder.date || new Date(),
        products: updatedProducts,
        deliveryDetails: finalDeliveryDetails,
        totalProductsAmount: finalTotalProductsAmount,
        deliveryCharge: finalDeliveryCharge,
        totalAmount: finalTotalAmount,
        paidAmount: finalPaidAmount,
        pendingAmount: finalPendingAmount,
        status: "Approved",
        orderCreatedBy: newdummyOrder.orderCreatedBy || "user",
        invoiceNo,
        payments: finalPaidAmount > 0 ? [{ amount: finalPaidAmount, date: new Date() }] : (Array.isArray(newdummyOrder.payments) ? newdummyOrder.payments : []),
        note: newdummyOrder.note,
        orderRemark: finalOrderRemark,
        taxType: targetTaxType,
      });

      // Save the new order to the database
      const savedOrder = await newOrder.save();

      // DEDUCT INVENTORY & LOG ADJUSTMENT FOR APPROVED APP ORDER
      for (const item of updatedProducts) {
        if (item.productId) {
          try {
            const productToDeduct = await Product.findById(item.productId);
            if (productToDeduct) {
              const prevStock = Number(productToDeduct.stock || 0);
              const qty = Number(item.quantity) || 1;
              const newStock = Math.max(0, prevStock - qty);
              productToDeduct.stock = newStock;
              if (productToDeduct.totalQuantity !== undefined) {
                productToDeduct.totalQuantity = Math.max(0, Number(productToDeduct.totalQuantity || 0) - qty);
              }
              await productToDeduct.save();

              try {
                await InventoryAdjustmentLog.create({
                  productId: productToDeduct._id,
                  productName: productToDeduct.name,
                  correctionType: "Stock Out",
                  actionType: "reduction",
                  quantity: qty,
                  previousStock: prevStock,
                  newStock: newStock,
                  previousDamagedStock: Number(productToDeduct.damagedStock || 0),
                  newDamagedStock: Number(productToDeduct.damagedStock || 0),
                  remarks: `App Order Approved #${savedOrder.orderId} (Customer: ${customerName})`,
                  adjustedByName: req.admin?.userName || "Admin (App Order Approval)",
                });
              } catch (logErr) {
                console.error("Error creating adjustment log in confirmOrder:", logErr);
              }

              try {
                await checkAndNotifyLowStock(productToDeduct);
              } catch (notifErr) {
                console.error("Error in checkAndNotifyLowStock in confirmOrder:", notifErr);
              }
            }
          } catch (deductErr) {
            console.error("Error deducting stock in confirmOrder:", deductErr);
          }
        }
      }

      // Create a new payment record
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
        ...(finalPaymentMode && { paymentMode: finalPaymentMode }),
      });
      await payment.save();

      // Auto-generate & persist Order Invoice PDF (and Payment Slip PDF if paid upfront)
      await maybeAutoGenerateOrderInvoicePdf(savedOrder._id);
      if (finalPaidAmount > 0) {
        await maybeAutoGeneratePaymentSlipPdf(payment._id);
      }

      // Update DummyOrder
      newdummyOrder.status = "approved";
      newdummyOrder.products = updatedProducts;
      newdummyOrder.totalProductsAmount = finalTotalProductsAmount;
      newdummyOrder.deliveryCharge = finalDeliveryCharge;
      newdummyOrder.totalAmount = finalTotalAmount;
      newdummyOrder.paidAmount = finalPaidAmount;
      newdummyOrder.pendingAmount = finalPendingAmount;
      newdummyOrder.taxType = targetTaxType;
      newdummyOrder.orderRemark = finalOrderRemark;
      if (finalPaymentMode) newdummyOrder.paymentMode = finalPaymentMode;
      await newdummyOrder.save();

      // Adjust customer's balance:
      // 1. Revert initial dummy pending amount from user's balance
      if (dummyInitialTaxType === "withTax") {
        userExists.totalWithTaxOrdersPendingAmount = Math.max(0, Number(((userExists.totalWithTaxOrdersPendingAmount || 0) - dummyInitialPending).toFixed(2)));
      } else if (dummyInitialTaxType === "withoutTax") {
        userExists.totalWithoutTaxOrdersPendingAmount = Math.max(0, Number(((userExists.totalWithoutTaxOrdersPendingAmount || 0) - dummyInitialPending).toFixed(2)));
      }

      // 2. Add new final approved pending amount
      if (targetTaxType === "withTax") {
        userExists.totalWithTaxOrdersPendingAmount = Number(((userExists.totalWithTaxOrdersPendingAmount || 0) + finalPendingAmount).toFixed(2));
      } else if (targetTaxType === "withoutTax") {
        userExists.totalWithoutTaxOrdersPendingAmount = Number(((userExists.totalWithoutTaxOrdersPendingAmount || 0) + finalPendingAmount).toFixed(2));
      }
      await userExists.save();

      // Socket notification
      try {
        const orderData = await Order.findById(savedOrder._id).populate("products.productId");
        if (orderData) {
          const products = [];
          (orderData.products || []).forEach((product) => {
            products.push({
              productId: product.productId?._id || product.productId,
              name: product.productId?.name || product.name,
              price: product.productId?.price || product.amount,
              quantity: product.quantity,
            });
          });
          const totalQuantity = (orderData.products || []).reduce((sum, p) => sum + (p.quantity || 0), 0);
          const notification = new adminNotification({
            orderId: orderData._id,
            products,
            totalPrice: orderData.totalAmount,
            totalQuantity,
          });
          await notification.save();
          createNotificationForAdmin(notification);
        }
      } catch (notifErr) {
        console.error("Error creating notification:", notifErr);
      }

      // Fetch payment history
      let paymentHistory = null;
      if (finalPaidAmount > 0) {
        const payments = await Payment.find({
          phoneNumber: customerPhone,
          taxType: targetTaxType,
        })
          .sort({ date: -1 })
          .limit(10);

        paymentHistory = payments.map((p) => {
          let balanceAfterPayment = targetTaxType === "withTax"
            ? userExists.totalWithTaxOrdersPendingAmount
            : userExists.totalWithoutTaxOrdersPendingAmount;
          const paymentIndex = payments.findIndex((item) => item._id.toString() === p._id.toString());
          for (let i = 0; i < paymentIndex; i++) {
            balanceAfterPayment += payments[i].paymentAmount;
          }
          return {
            date: p.date,
            paymentAmount: p.paymentAmount,
            paymentMode: p.paymentMode,
            balanceAfterPayment,
            newOrderPendingAmount: balanceAfterPayment,
          };
        });
      }

      const resultTotalPendingAmount = targetTaxType === "withTax"
        ? userExists.totalWithTaxOrdersPendingAmount
        : userExists.totalWithoutTaxOrdersPendingAmount;

      return res.status(201).json({
        message: "Order approved successfully",
        order: savedOrder,
        paymentHistory: paymentHistory ? {
          userName: userExists.fullName,
          payments: paymentHistory,
          totalPendingAmount: resultTotalPendingAmount,
        } : null,
        success: true,
      });
    } else if (normalizedStatus === "rejected") {
      newdummyOrder.status = "rejected";
      await newdummyOrder.save();

      // Revert initial dummy pending amount since order is rejected
      if (dummyInitialTaxType === "withTax") {
        userExists.totalWithTaxOrdersPendingAmount = Math.max(0, Number(((userExists.totalWithTaxOrdersPendingAmount || 0) - dummyInitialPending).toFixed(2)));
      } else if (dummyInitialTaxType === "withoutTax") {
        userExists.totalWithoutTaxOrdersPendingAmount = Math.max(0, Number(((userExists.totalWithoutTaxOrdersPendingAmount || 0) - dummyInitialPending).toFixed(2)));
      }
      await userExists.save();

      return res.status(200).json({
        message: "Order rejected successfully",
        order: newdummyOrder,
        success: true,
      });
    }
  } catch (error) {
    console.error("Error in confirmOrder:", error);
    return res.status(500).json({
      message: "Internal server error",
      error: error.message,
      success: false,
    });
  }
};

const orderHistory = async (req, res) => {
  try {
    const { userId } = req.params;
    const {
      searchTitle,
      search,
      q,
      startDate,
      endDate,
      status,
      taxType,
      page = 1,
      limit = 10,
      sort = "desc",
    } = req.query;
    const currentPage = parseInt(page) || 1;
    const pageSize = parseInt(limit) || 10;
    const skip = (currentPage - 1) * pageSize;

    // Resolve user by ObjectId, userId, or phone
    let userExists = null;
    const cleanUserId = String(userId).trim();
    if (mongoose.Types.ObjectId.isValid(cleanUserId)) {
      userExists = await User.findById(cleanUserId);
    }
    if (!userExists) {
      userExists = await User.findOne({ userId: cleanUserId });
    }
    if (!userExists) {
      userExists = await User.findOne({ phone: cleanUserId });
    }

    if (!userExists) {
      return res.status(200).json({
        message: "Order history retrieved successfully",
        orders: [],
        totalOrders: 0,
        totalPages: 0,
        currentPage,
        limit: pageSize,
        hasNextPage: false,
        hasPrevPage: false,
        success: true,
      });
    }

    const resolvedUserId = userExists._id;

    // Fetch dummy orders for this user
    const dummyOrders = await DummyOrder.find({
      userId: resolvedUserId,
    }).sort({ createdAt: -1 });

    // Fetch confirmed orders for this user
    const confirmedOrders = await Order.find({
      userId: resolvedUserId,
    }).sort({ createdAt: -1 });

    const formatOrderProductsForCustomer = (prods = []) =>
      prods.map((p) => {
        const numericAmt = Number((Number(p.amount) || 0).toFixed(2));
        const fixedAmt = formatTwoDecimalString(numericAmt);
        const formattedAmt = formatIndianCurrency(numericAmt);
        return {
          name: p.name || "Unknown Product",
          id: p.productId,
          amount: fixedAmt,
          numericAmount: numericAmt,
          formattedAmount: formattedAmt,
          displayAmount: formattedAmt,
          price: fixedAmt,
          numericPrice: numericAmt,
          formattedPrice: formattedAmt,
          displayPrice: formattedAmt,
        };
      });

    // Format confirmed orders
    const formattedConfirmedOrders = confirmedOrders.map((order) => {
      const createdDate = order.createdAt || order.date || new Date();
      const numericTotal = Number((Number(order.totalAmount) || 0).toFixed(2));
      const numericPaid = Number((Number(order.paidAmount) || 0).toFixed(2));
      const numericPending = Number((Number(order.pendingAmount) || 0).toFixed(2));
      const formattedTotal = formatIndianCurrency(numericTotal);
      const formattedPaid = formatIndianCurrency(numericPaid);
      const formattedPending = formatIndianCurrency(numericPending);
      const isConfirmedEligible = isOrderEligibleForInvoice(order, false).ok;
      const isOrderWithoutTax =
        order.withoutTax === true ||
        order.taxType === "withoutTax" ||
        (Array.isArray(order.products) &&
          order.products.length > 0 &&
          order.products.every((p) => p?.withoutTax === true));
      const resolvedTaxType = isOrderWithoutTax ? "withoutTax" : "withTax";
      return {
        _id: order._id,
        productsName: formatOrderProductsForCustomer(order.products || []),
        totalAmount: formatTwoDecimalString(numericTotal),
        numericTotalAmount: numericTotal,
        formattedTotalAmount: formattedTotal,
        displayTotalAmount: formattedTotal,
        paidAmount: formatTwoDecimalString(numericPaid),
        numericPaidAmount: numericPaid,
        formattedPaidAmount: formattedPaid,
        displayPaidAmount: formattedPaid,
        pendingAmount: formatTwoDecimalString(numericPending),
        numericPendingAmount: numericPending,
        formattedPendingAmount: formattedPending,
        displayPendingAmount: formattedPending,
        status: order.status === "Pending" ? "Approved" : (order.status || "Approved"),
        orderId: order.orderId || `ORD-${order._id.toString().slice(-6).toUpperCase()}`,
        invoiceNo: order.invoiceNo || null,
        hasInvoice: isConfirmedEligible,
        invoicePdfGenerated: Boolean(order.invoicePdfUrl),
        invoicePdfUrl: order.invoicePdfUrl || null,
        invoiceViewUrl: isConfirmedEligible
          ? `/api/user/orders/invoice-pdf/${order._id}?download=false&taxType=${resolvedTaxType}&customerCopy=true`
          : null,
        invoiceDownloadUrl: isConfirmedEligible
          ? `/api/user/orders/invoice-pdf/${order._id}?download=true&taxType=${resolvedTaxType}&customerCopy=true`
          : null,
        taxType: resolvedTaxType,
        paymentMode: order.paymentMode || "Cash",
        date: new Date(createdDate).toLocaleDateString("en-US", {
          month: "short",
          day: "2-digit",
          year: "numeric",
        }),
        createdAt: createdDate,
      };
    });

    // Format dummy orders
    const formattedDummyOrders = dummyOrders.map((order) => {
      const createdDate = order.createdAt || order.date || new Date();
      let orderStatus = "Pending";
      if (order.status === "approved") orderStatus = "Approved";
      else if (order.status === "rejected") orderStatus = "Rejected";
      const numericTotal = Number((Number(order.totalAmount) || 0).toFixed(2));
      const numericPaid = Number((Number(order.paidAmount) || 0).toFixed(2));
      const numericPending = Number((Number(order.pendingAmount) || 0).toFixed(2));
      const formattedTotal = formatIndianCurrency(numericTotal);
      const formattedPaid = formatIndianCurrency(numericPaid);
      const formattedPending = formatIndianCurrency(numericPending);

      return {
        _id: order._id,
        productsName: formatOrderProductsForCustomer(order.products || []),
        totalAmount: formatTwoDecimalString(numericTotal),
        numericTotalAmount: numericTotal,
        formattedTotalAmount: formattedTotal,
        displayTotalAmount: formattedTotal,
        paidAmount: formatTwoDecimalString(numericPaid),
        numericPaidAmount: numericPaid,
        formattedPaidAmount: formattedPaid,
        displayPaidAmount: formattedPaid,
        pendingAmount: formatTwoDecimalString(numericPending),
        numericPendingAmount: numericPending,
        formattedPendingAmount: formattedPending,
        displayPendingAmount: formattedPending,
        status: orderStatus,
        orderId: `APP-${order._id.toString().slice(-6).toUpperCase()}`,
        invoiceNo: null,
        hasInvoice: false,
        invoicePdfGenerated: false,
        invoicePdfUrl: null,
        invoiceViewUrl: null,
        invoiceDownloadUrl: null,
        taxType: order.taxType || "withoutTax",
        paymentMode: order.paymentMode || "Cash",
        date: new Date(createdDate).toLocaleDateString("en-US", {
          month: "short",
          day: "2-digit",
          year: "numeric",
        }),
        createdAt: createdDate,
      };
    });

    // Merge logic: If confirmed orders exist, prioritize them and only add non-approved dummy orders.
    // If no confirmed orders exist or a dummy order has not been migrated, include the dummy order.
    let allOrders = [];
    if (formattedConfirmedOrders.length > 0) {
      allOrders = [...formattedConfirmedOrders];
      for (const d of formattedDummyOrders) {
        if (d.status !== "Approved") {
          allOrders.push(d);
        }
      }
    } else {
      allOrders = [...formattedDummyOrders];
    }

    // Apply date range filter
    if (startDate || endDate) {
      const start = startDate ? new Date(startDate).getTime() : null;
      let end = null;
      if (endDate) {
        const e = new Date(endDate);
        e.setHours(23, 59, 59, 999);
        end = e.getTime();
      }
      allOrders = allOrders.filter((order) => {
        const t = new Date(order.createdAt || order.date).getTime();
        if (start && t < start) return false;
        if (end && t > end) return false;
        return true;
      });
    }

    // Apply status filter: pending, approved, completed, canceled / cancelled, ordered, all
    if (status && status.toString().trim().toLowerCase() !== "all") {
      const st = status.toString().trim().toLowerCase();
      if (st === "pending") {
        allOrders = allOrders.filter((o) => (o.status || "").toLowerCase() === "pending");
      } else if (st === "approved") {
        allOrders = allOrders.filter((o) => (o.status || "").toLowerCase() === "approved");
      } else if (st === "completed") {
        allOrders = allOrders.filter((o) => {
          const s = (o.status || "").toLowerCase();
          return s === "completed" || s === "payment completed" || s === "delivered";
        });
      } else if (st === "canceled" || st === "cancelled" || st === "rejected") {
        allOrders = allOrders.filter((o) => {
          const s = (o.status || "").toLowerCase();
          return s === "canceled" || s === "cancelled" || s === "rejected";
        });
      } else if (st === "ordered") {
        allOrders = allOrders.filter((o) => {
          const s = (o.status || "").toLowerCase();
          return s !== "canceled" && s !== "cancelled" && s !== "rejected";
        });
      } else {
        allOrders = allOrders.filter((o) => (o.status || "").toLowerCase().includes(st));
      }
    }

    // Apply taxType filter if specified
    if (taxType && taxType.toString().trim().toLowerCase() !== "all") {
      allOrders = allOrders.filter((o) => (o.taxType || "withoutTax") === taxType);
    }

    // Apply search filter
    const searchTerm = (searchTitle || search || q || "").toString().trim().toLowerCase();
    if (searchTerm) {
      allOrders = allOrders.filter((order) => {
        const hasMatchingProduct = (order.productsName || []).some((p) =>
          p.name?.toLowerCase().includes(searchTerm)
        );
        const matchesMongoId = order._id?.toString().toLowerCase().includes(searchTerm);
        const matchesOrderId = order.orderId?.toLowerCase().includes(searchTerm);
        const matchesInvoice = order.invoiceNo?.toLowerCase().includes(searchTerm);
        const matchesStatus = order.status?.toLowerCase().includes(searchTerm);
        const matchesMode = order.paymentMode?.toLowerCase().includes(searchTerm);
        const matchesAmount =
          order.totalAmount?.toString().toLowerCase().includes(searchTerm) ||
          order.numericTotalAmount?.toString().includes(searchTerm);
        return hasMatchingProduct || matchesMongoId || matchesOrderId || matchesInvoice || matchesStatus || matchesMode || matchesAmount;
      });
    }

    // Apply sort (default: newest first; only asc/oldest sorts oldest-first)
    const rawOrderSort = (sort || req.query.sortOrder || req.query.sortBy || "desc").toString().trim().toLowerCase();
    const isOrderAsc = rawOrderSort === "asc" || rawOrderSort === "oldest" || rawOrderSort === "1";
    if (isOrderAsc) {
      allOrders.sort((a, b) => new Date(a.createdAt || a.date) - new Date(b.createdAt || b.date));
    } else {
      allOrders.sort((a, b) => new Date(b.createdAt || b.date) - new Date(a.createdAt || a.date));
    }

    const totalOrders = allOrders.length;
    const totalPages = Math.ceil(totalOrders / pageSize) || 1;
    const paginatedOrders = allOrders.slice(skip, skip + pageSize);

    return res.status(200).json({
      message: "Order history retrieved successfully",
      orders: paginatedOrders,
      totalOrders,
      totalPages,
      currentPage,
      limit: pageSize,
      hasNextPage: currentPage < totalPages,
      hasPrevPage: currentPage > 1,
      success: true,
    });
  } catch (error) {
    console.error("Error in orderHistory:", error);
    return res.status(500).json({
      message: "Internal server error",
      error: error.message,
      success: false,
    });
  }
};

const getAllPendingPayments = async (req, res) => {
  try {
    // Get the userId from the request parameters and the number of days from the query parameter
    const { userId } = req.params;
    const { days } = req.query;

    // Validate the 'days' parameter
    if (!days || isNaN(days) || days <= 0) {
      return res.status(400).json({
        message: "Invalid or missing 'days' query parameter",
        success: false,
      });
    }

    // Validate the 'userId'
    if (!mongoose.Types.ObjectId.isValid(userId)) {
      return res.status(400).json({
        message: "Invalid userId",
        success: false,
      });
    }

    // Check if the user exists
    const userExists = await User.findById(userId);
    if (!userExists) {
      return res
        .status(404)
        .json({ message: "User not found", success: false });
    }

    // Calculate the date based on the number of days
    const startDate = new Date();
    startDate.setDate(startDate.getDate() - parseInt(days));

    // Query to find orders with pending payments for the specific user created within the specified number of days
    const pendingPayments = await Order.find({
      userId, // Filter for the specific user
      status: "Pending", // Filter for pending orders
      createdAt: { $gte: startDate }, // Filter for orders created within the specified date range
    }).select("pendingAmount");

    // Check if there are no pending payments
    if (!pendingPayments || pendingPayments.length === 0) {
      return res.status(404).json({
        message: `No pending payments found for the user in the last ${days} days`,
        success: false,
      });
    }

    // Calculate the total sum of pending payments
    const numericTotalPending = Number(
      pendingPayments.reduce((sum, order) => sum + (Number(order.pendingAmount) || 0), 0).toFixed(2)
    );
    const formattedPendingPayments = pendingPayments.map((order) => {
      const numericPending = Number((Number(order.pendingAmount) || 0).toFixed(2));
      return {
        _id: order._id,
        pendingAmount: formatTwoDecimalString(numericPending),
        numericPendingAmount: numericPending,
        formattedPendingAmount: formatIndianCurrency(numericPending),
      };
    });

    // Return the pending payments and the total sum
    res.status(200).json({
      message: `Pending payments retrieved successfully for the user in the last ${days} days`,
      totalPendingAmount: formatTwoDecimalString(numericTotalPending),
      numericTotalPendingAmount: numericTotalPending,
      formattedTotalPendingAmount: formatIndianCurrency(numericTotalPending),
      pendingPayments: formattedPendingPayments,
      success: true,
    });
  } catch (error) {
    res.status(500).json({
      message: "Internal server error",
      error: error.message,
      success: false,
    });
  }
};

const addOrder = async (req, res) => {
  try {
    const { userId, date, products, deliveryDetails, paidAmount = 0, deliveryCharge, totalAmount, orderRemark } = req.body;

    // Validate required fields
    if (!userId) {
      return res.status(400).json({
        message: "userId is required",
        success: false,
      });
    }

    if (!products || !Array.isArray(products) || products.length === 0) {
      return res.status(400).json({
        message: "products is required and should be a non-empty array",
        success: false,
      });
    }

    if (paidAmount < 0) {
      return res.status(400).json({
        message: "paidAmount should be a non-negative number",
        success: false,
      });
    }

    if (totalAmount === undefined || totalAmount === null || totalAmount < 0) {
      return res.status(400).json({
        message: "totalAmount is required and should be a non-negative number",
        success: false,
      });
    }

    // Resolve user by ObjectId, userId, or phone
    let userExists = null;
    const cleanUserId = String(userId).trim();
    if (mongoose.Types.ObjectId.isValid(cleanUserId)) {
      userExists = await User.findById(cleanUserId);
    }
    if (!userExists) {
      userExists = await User.findOne({ userId: cleanUserId });
    }
    if (!userExists) {
      userExists = await User.findOne({ phone: cleanUserId });
    }

    if (!userExists) {
      return res.status(404).json({
        message: "User not found",
        success: false,
      });
    }

    const resolvedUserId = userExists._id;

    // Validate delivery details
    if (deliveryDetails) {
      // if (!deliveryDetails.phone || !/^\d{10}$/.test(deliveryDetails.phone)) {
      //   return res.status(400).json({
      //     message: "Valid phone number is required",
      //     success: false,
      //   });
      // }
      if (deliveryDetails.email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(deliveryDetails.email)) {
        return res.status(400).json({
          message: "Invalid email format",
          success: false,
        });
      }
    }

    // Fetch delivery details from user if not provided
    let finalDeliveryDetails = {
      name: deliveryDetails?.name || userExists.fullName,
      phone: deliveryDetails?.phone || userExists.phone,
      address: deliveryDetails?.address || userExists.address,
      email: deliveryDetails?.email || userExists.email,
    };

    // Calculate total amount and prepare items array
    let calculateTotalAmount = 0;
    const items = [];

    let taxTypeForPayment;
    const requestedQtyByProduct = new Map();
    const productDetailsMap = new Map();

    for (const product of products) {
      const { productId, quantity, withoutTax, amount, productsTotalAmount } = product;

      if (!productId || !quantity || withoutTax === undefined || amount === undefined || productsTotalAmount === undefined) {
        return res.status(400).json({
          message: "productId, quantity, amount, productsTotalAmount, and withoutTax are required for each product",
          success: false,
        });
      }
      if (!mongoose.Types.ObjectId.isValid(productId)) {
        return res.status(400).json({
          message: `Invalid productId: ${productId}`,
          success: false,
        });
      }
      const parsedQuantity = Number(quantity);
      if (!parsedQuantity || parsedQuantity <= 0) {
        return res.status(400).json({
          message: `Invalid quantity for product: ${productId}`,
          success: false,
        });
      }

      let productDetails = productDetailsMap.get(String(productId));
      if (!productDetails) {
        productDetails = await Product.findById(productId);
        if (!productDetails) {
          return res.status(404).json({
            message: `Product with ID ${productId} not found`,
            success: false,
          });
        }
        productDetailsMap.set(String(productId), productDetails);
      }

      if (productDetails.isVisible === false) {
        return res.status(400).json({
          message: `Product '${productDetails.name}' is currently unavailable`,
          success: false,
        });
      }

      const prevRequested = requestedQtyByProduct.get(String(productId)) || 0;
      const totalRequested = prevRequested + parsedQuantity;
      requestedQtyByProduct.set(String(productId), totalRequested);

      const availableStock = Number(productDetails.stock || 0);
      if (availableStock <= 0) {
        return res.status(400).json({
          message: `Product '${productDetails.name}' is out of stock (0 available). Please add stock first.`,
          success: false,
        });
      }
      if (availableStock < totalRequested) {
        return res.status(400).json({
          message: `Insufficient stock for '${productDetails.name}'. Available: ${availableStock}, Requested: ${totalRequested}. Please add stock first.`,
          success: false,
        });
      }
    }

    for (const product of products) {
      const { productId, quantity, withoutTax, amount, productsTotalAmount, remark } = product;

      if (withoutTax === true) {
        taxTypeForPayment = "withoutTax";
      } else {
        taxTypeForPayment = "withTax";
      }

      const productDetails = productDetailsMap.get(String(productId));

      // Calculate total price for the product
      const productFinalPrice = withoutTax
        ? productDetails.totalAmountWithOutTax
        : productDetails.totalAmountWithTax;
      const productTotal = productFinalPrice * quantity;
      calculateTotalAmount += productTotal;

      // Add product details to the items array
      items.push({
        productId,
        name: productDetails.name,
        amount,
        quantity,
        productsTotalAmount,
        remark,
        total: productTotal,
        points: productDetails.points,
        discount: productDetails.discount,
        tax: productDetails.tax,
        model: productDetails.model,
        category: productDetails.category,
        description: productDetails.description,
        image: productDetails.image,
        totalAmountWithTax: productDetails.totalAmountWithTax,
        totalAmountWithOutTax: productDetails.totalAmountWithOutTax,
        deliveryCharge: productDetails.deliveryCharge,
        withoutTax: withoutTax || false,
      });
    }

    // Validate paid amount
    if (paidAmount > totalAmount) {
      return res.status(400).json({
        message: 'Paid amount cannot be greater than total amount',
        success: false,
      });
    }

    // Generate order ID and determine status
    const newOrderId = await generateOrderId();
    const status = totalAmount === paidAmount ? "Completed" : "Pending";

    // Create new order with rounded amounts
    const roundedTotalAmount = Number(totalAmount.toFixed(2));
    const roundedPaidAmount = Number(paidAmount.toFixed(2));
    const roundedPendingAmount = Number((totalAmount - paidAmount).toFixed(2));
    const roundedDeliveryCharge = Number((deliveryCharge || 0).toFixed(2));

    const newOrder = new Order({
      orderId: newOrderId,
      userId: resolvedUserId,
      date: date ? new Date(date) : new Date(),
      products: items,
      deliveryDetails: finalDeliveryDetails,
      status,
      totalAmount: roundedTotalAmount,
      paidAmount: roundedPaidAmount,
      pendingAmount: roundedPendingAmount,
      deliveryCharge: roundedDeliveryCharge,
      invoiceNo: await generateInvoiceNo(),
      taxType: taxTypeForPayment,
      orderCreatedBy: "admin",
      orderRemark
    });

    // Add initial payment if paidAmount > 0
    let createdAdminPayment = null;
    if (roundedPaidAmount > 0) {
      newOrder.payments.push({
        amount: roundedPaidAmount
      });

      // Create a new payment record
      const payment = new Payment({
        customerName: finalDeliveryDetails.name,
        phoneNumber: finalDeliveryDetails.phone,
        address: finalDeliveryDetails.address,
        paymentAmount: roundedPaidAmount,
        orderId: newOrder.orderId,
        ordersPendingAmount: roundedTotalAmount,
        taxType: taxTypeForPayment,
        remark: orderRemark,
        date: date ? new Date(date) : new Date(),
        ...(req.body.paymentMode && { paymentMode: req.body.paymentMode })
      });
      createdAdminPayment = await payment.save();
    } else {
      // Create a payment record for pending amount
      const payment = new Payment({
        customerName: finalDeliveryDetails.name,
        phoneNumber: finalDeliveryDetails.phone,
        address: finalDeliveryDetails.address,
        orderId: newOrder.orderId,
        ordersPendingAmount: roundedTotalAmount,
        taxType: taxTypeForPayment,
        date: date ? new Date(date) : new Date(),
        ...(req.body.paymentMode && { paymentMode: req.body.paymentMode })
      });
      await payment.save();
    }

    // Save the order
    const savedOrder = await newOrder.save();

    // Auto-generate & persist Invoice PDF (and Payment Slip if upfront payment > 0)
    await maybeAutoGenerateOrderInvoicePdf(savedOrder._id);
    if (createdAdminPayment) {
      await maybeAutoGeneratePaymentSlipPdf(createdAdminPayment._id);
    }

    // DEDUCT INVENTORY & LOG ADJUSTMENT FOR DIRECT ADMIN ORDER
    for (const item of items) {
      if (item.productId) {
        try {
          const productToDeduct = await Product.findById(item.productId);
          if (productToDeduct) {
            const prevStock = Number(productToDeduct.stock || 0);
            const qty = Number(item.quantity) || 1;
            const newStock = Math.max(0, prevStock - qty);
            productToDeduct.stock = newStock;
            if (productToDeduct.totalQuantity !== undefined) {
              productToDeduct.totalQuantity = Math.max(0, Number(productToDeduct.totalQuantity || 0) - qty);
            }
            await productToDeduct.save();

            try {
              await InventoryAdjustmentLog.create({
                productId: productToDeduct._id,
                productName: productToDeduct.name,
                correctionType: "Stock Out",
                actionType: "reduction",
                quantity: qty,
                previousStock: prevStock,
                newStock: newStock,
                previousDamagedStock: Number(productToDeduct.damagedStock || 0),
                newDamagedStock: Number(productToDeduct.damagedStock || 0),
                remarks: `Direct Admin Order #${savedOrder.orderId}`,
                adjustedByName: req.admin?.userName || "Admin (Direct Order)",
              });
            } catch (logErr) {
              console.error("Error creating adjustment log in addOrder:", logErr);
            }

            try {
              await checkAndNotifyLowStock(productToDeduct);
            } catch (notifErr) {
              console.error("Error in checkAndNotifyLowStock in addOrder:", notifErr);
            }
          }
        } catch (deductErr) {
          console.error("Error deducting stock in addOrder:", deductErr);
        }
      }
    }

    // Update user's total pending amount
    if (taxTypeForPayment === "withTax") {
      userExists.totalWithTaxOrdersPendingAmount = (userExists.totalWithTaxOrdersPendingAmount || 0) + roundedPendingAmount;
    } else if (taxTypeForPayment === "withoutTax") {
      userExists.totalWithoutTaxOrdersPendingAmount = (userExists.totalWithoutTaxOrdersPendingAmount || 0) + roundedPendingAmount;
    }
    await userExists.save();

    // If payment was made, fetch and format payment history
    let paymentHistory = null;
    if (roundedPaidAmount > 0) {
      // Get all payments for the user
      const payments = await Payment.find({
        phoneNumber: userExists.phone, taxType: taxTypeForPayment
      })
        .sort({ date: -1 })
        .limit(10);

      // Format payment details
      paymentHistory = payments.map(payment => {
        // Calculate balance after this payment
        let balanceAfterPayment = 0;
        if (taxTypeForPayment === "withTax") {
          balanceAfterPayment = userExists.totalWithTaxOrdersPendingAmount;
        } else if (taxTypeForPayment === "withoutTax") {
          balanceAfterPayment = userExists.totalWithoutTaxOrdersPendingAmount;
        }
        const paymentIndex = payments.findIndex(p => p._id.toString() === payment._id.toString());
        for (let i = 0; i < paymentIndex; i++) {
          balanceAfterPayment += payments[i].paymentAmount;
        }

        return {
          date: payment.date,
          paymentAmount: payment.paymentAmount,
          paymentMode: payment.paymentMode,
          balanceAfterPayment: balanceAfterPayment,
          newOrderPendingAmount: balanceAfterPayment
        };
      });
    }
    let resultTotalPendingAmount = 0;
    if (taxTypeForPayment === "withTax") {
      resultTotalPendingAmount = userExists.totalWithTaxOrdersPendingAmount;
    } else if (taxTypeForPayment === "withoutTax") {
      resultTotalPendingAmount = userExists.totalWithoutTaxOrdersPendingAmount;
    }

    res.status(201).json({
      message: "Order added successfully",
      order: savedOrder,
      paymentHistory: paymentHistory ? {
        userName: userExists.fullName,
        payments: paymentHistory,
        totalPendingAmount: resultTotalPendingAmount,
      } : null,
      success: true,
    });
  } catch (error) {
    console.error("Error in addOrder:", error);
    res.status(500).json({
      message: "Internal server error",
      error: error.message,
      success: false,
    });
  }
};

const editOrder = async (req, res) => {
  try {
    const { orderId } = req.params; // Extract orderId from request parameters
    let { date, oldProducts, newProducts, deliveryDetails, status, paidAmount: pA, deliveryCharge, totalAmount, orderRemark } = req.body;
    const paidAmount = Number(pA);

    if (paidAmount <= 0) return res.status(400).json({
      message: 'paidAmount is required and should be a positive number',
      success: false
    });

    // Validate MongoDB ObjectId for orderId
    if (!mongoose.Types.ObjectId.isValid(orderId)) {
      return res.status(400).json({
        message: "Invalid orderId",
        success: false,
      });
    }

    // Find the order by ID
    const order = await Order.findById(orderId);
    if (!order) {
      return res.status(404).json({
        message: "Order not found",
        success: false,
      });
    }

    // Find the user to update totalOrdersPendingAmount
    const user = await User.findById(order.userId);
    if (!user) {
      return res.status(404).json({
        message: "User not found",
        success: false,
      });
    }

    // Store the old pending amount to calculate the difference
    const oldPendingAmount = order.pendingAmount;

    let calculateTotalAmount = 0;
    let products = [];
    let taxTypeForPayment = req.body.withoutTax === true
      ? "withoutTax"
      : req.body.withoutTax === false
      ? "withTax"
      : order.taxType || "withTax";

    if (oldProducts) {
      if (!Array.isArray(oldProducts)) {
        return res.status(400).json({
          message: "oldProducts should be an array",
          success: false,
        });
      }
      for (const product of oldProducts) {
        const { quantity, amount, withoutTax, totalAmountWithTax, totalAmountWithOutTax } = product;
        if (withoutTax === true) {
          taxTypeForPayment = "withoutTax";
        } else if (withoutTax === false) {
          taxTypeForPayment = "withTax";
        }
        const qty = Number(quantity) || 1;
        const unitRate =
          Number(amount) > 0
            ? Number(amount)
            : Number(withoutTax ? totalAmountWithOutTax : totalAmountWithTax) || 0;
        const productTotal = Number((unitRate * qty).toFixed(2));
        calculateTotalAmount += productTotal;
        products.push({
          ...product,
          quantity: qty,
          amount: unitRate,
          productsTotalAmount:
            Number(product.productsTotalAmount) > 0
              ? Number(product.productsTotalAmount)
              : productTotal,
        });
      }
    }

    if (newProducts) {
      if (!Array.isArray(newProducts) || newProducts.length === 0) {
        return res.status(400).json({
          message: "newProducts should be an array and not empty",
          success: false,
        });
      }

      // check newProducts already exist in oldProducts
      const existingProductIds = oldProducts?.map(product => product.productId.toString());
      const newProductIds = newProducts?.map(product => product.productId.toString());
      const duplicateProducts = newProductIds?.filter(productId => existingProductIds?.includes(productId));
      if (duplicateProducts?.length > 0) {
        return res.status(400).json({
          message: `Products with IDs ${duplicateProducts.join(", ")} already exist in the order`,
          success: false,
        });
      }

      if (newProducts && Array.isArray(newProducts) && newProducts.length > 0) {
        for (const product of newProducts) {
          const { productId, quantity, amount, withoutTax, productsTotalAmount, remark } = product;

          // Validate MongoDB ObjectId for productId
          if (!mongoose.Types.ObjectId.isValid(productId)) {
            return res.status(400).json({
              message: `Invalid productId: ${productId}`,
              success: false,
            });
          }

          // Fetch product details from the database
          const productDetails = await Product.findById(productId);
          if (!productDetails) {
            return res.status(404).json({
              message: `Product with ID ${productId} not found`,
              success: false,
            });
          }
          const qty = Number(quantity) || 1;
          const fallbackRate = withoutTax
            ? Number(productDetails.totalAmountWithOutTax) || 0
            : Number(productDetails.totalAmountWithTax) || 0;
          const unitRate = Number(amount) > 0 ? Number(amount) : fallbackRate;
          const productTotal = Number((unitRate * qty).toFixed(2));
          calculateTotalAmount += productTotal;

          let item = {
            productId,
            name: productDetails.name,
            amount: unitRate,
            productsTotalAmount:
              Number(productsTotalAmount) > 0 ? Number(productsTotalAmount) : productTotal,
            remark,
            points: productDetails.points,
            discount: productDetails.discount,
            tax: productDetails.tax,
            model: productDetails.model,
            category: productDetails.category,
            description: productDetails.description,
            image: productDetails.image,
            totalAmountWithTax: productDetails.totalAmountWithTax,
            totalAmountWithOutTax: productDetails.totalAmountWithOutTax,
            deliveryCharge: productDetails.deliveryCharge,
            quantity: qty,
            withoutTax,
          };
          products.push(item);
        }
      }
    }
    if (date) {
      order.date = new Date(date);
    }

    if (products && products.length > 0) {
      const normalizedDelivery =
        deliveryCharge !== undefined && deliveryCharge !== null && deliveryCharge !== ""
          ? Number(deliveryCharge)
          : Number(order.deliveryCharge) || 0;
      order.totalProductsAmount = Number(calculateTotalAmount.toFixed(2));
      order.totalAmount =
        totalAmount !== undefined && totalAmount !== null && totalAmount !== ""
          ? Number(totalAmount)
          : Number((order.totalProductsAmount + normalizedDelivery).toFixed(2));
      order.pendingAmount = Math.max(0, Number((order.totalAmount - order.paidAmount).toFixed(2)));
      order.products = products;
      order.taxType = taxTypeForPayment;
      order.invoicePdfUrl = null;
      order.invoicePdfPublicId = null;
    }

    if (deliveryCharge !== undefined && deliveryCharge !== null && deliveryCharge !== "") {
      const parsedDelivery = Number(deliveryCharge);
      if (isNaN(parsedDelivery) || parsedDelivery < 0) {
        return res.status(400).json({
          message: 'deliveryCharge should be a positive number',
          success: false
        });
      }
      order.deliveryCharge = parsedDelivery;
      order.totalAmount = Number((order.totalProductsAmount + parsedDelivery).toFixed(2));
      order.pendingAmount = Math.max(0, Number((order.totalAmount - order.paidAmount).toFixed(2)));
    }

    if (totalAmount) {
      if (totalAmount < 0) {
        return res.status(400).json({
          message: 'totalAmount should be a positive number',
          success: false
        });
      }
      const expectedTotal = deliveryCharge
        ? Number((order.totalProductsAmount + deliveryCharge).toFixed(2))
        : Number((order.totalProductsAmount + order.deliveryCharge).toFixed(2));
      // if (Number(totalAmount.toFixed(2)) !== expectedTotal) {
      //   return res.status(400).json({
      //     message: `totalAmount should be equal to totalProductsAmount+deliveryCharge it should be equal to ${expectedTotal}`,
      //     success: false
      //   });
      // }

      const totalPaidBefore = paidAmount ? Number((order.paidAmount + paidAmount).toFixed(2)) : Number(order.paidAmount.toFixed(2));
      // if (Number(totalPaidBefore.toFixed(2)) > Number(totalAmount.toFixed(2))) {
      //   return res.status(400).json({
      //     message: 'amount is greater than total amount',
      //     success: false,
      //   });
      // }

      order.totalAmount = totalAmount;
      order.pendingAmount = order.totalAmount - order.paidAmount;
    }

    if (paidAmount) {
      const totalPaidBefore = order.payments.reduce((sum, pay) => sum + (pay.amount || 0), 0);

      // Compare only up to two decimals
      const totalPaid = Number((totalPaidBefore + paidAmount).toFixed(2));
      const totalAmount = Number(order.totalAmount.toFixed(2));
      if (totalPaid > totalAmount) {
        return res.status(400).json({
          message: 'amount is greater than total amount',
          success: false,
        });
      }
      order.paidAmount = totalPaidBefore + paidAmount;
      order.pendingAmount = order.totalAmount - order.paidAmount;
      order.payments.push({
        amount: paidAmount
      });
      if (order.totalAmount === order.paidAmount) {
        order.status = "Completed";
        const refferalPoints = await ReferralPoints.findOne({});

        const reward = order.products.reduce(
          (sum, product) => sum + (product.points || 0) * product.quantity,
          0
        );
        const redeemAmount = (reward / 100) * refferalPoints.amount;
        const redemptionEntry = {
          type: "Points Added",
          status: "Accept",
          points: reward,
          amount: redeemAmount,
          createdAt: new Date(),
        };

        const updatedRefferal = await Referral.findOneAndUpdate(
          { userId: order.userId },
          {
            $push: { redeemHistory: redemptionEntry },
            $inc: { "earnings.totalPoints": reward }
          }
        );
      }
    }

    // Update delivery details if provided
    for (let key in deliveryDetails) {
      if (key === "phone") {
        const validPhone = /^\d{10}$/.test(deliveryDetails[key]);
        if (!validPhone) return res.status(400).json({ message: "Invalid phone number", success: false });
      }
    }
    if (deliveryDetails) {
      order.deliveryDetails = {
        ...order.deliveryDetails,
        ...deliveryDetails,
      };
    }

    // Update status if provided
    if (status) {
      const validStatuses = ["Pending", "Completed", "Canceled"];
      if (!validStatuses.includes(status)) {
        return res.status(400).json({
          message: "Invalid status value",
          success: false,
        });
      }
      //if status is completed then set paidAmount=totalAmount
      if (status === "Completed") {
        if (order.pendingAmount > 0) {
          return res.status(400).json({
            message: "Pending amount should be 0 to set status as completed",
            success: false,
          });
        }
        const refferalPoints = await ReferralPoints.findOne({});

        const reward = order.products.reduce(
          (sum, product) => sum + (product.points || 0) * product.quantity,
          0
        );
        const redeemAmount = (reward / 100) * refferalPoints.amount;
        const redemptionEntry = {
          type: "Points Added",
          status: "Accept",
          points: reward,
          amount: redeemAmount,
          createdAt: new Date(),
        };

        const updatedRefferal = await Referral.findOneAndUpdate(
          { userId: order.userId },
          {
            $push: { redeemHistory: redemptionEntry },
            $inc: { "earnings.totalPoints": reward }
          }
        );
        console.log('updatedRefferal', updatedRefferal);
        order.paidAmount = order.totalAmount;
        order.pendingAmount = 0;
      }
      order.status = status;
    }
    if (orderRemark) {
      order.orderRemark = orderRemark;
    }

    // Save the updated order
    await order.save();

    // Update user's totalOrdersPendingAmount
    const newPendingAmount = order.pendingAmount;
    const pendingAmountDifference = newPendingAmount - oldPendingAmount;

    if (taxTypeForPayment === "withTax") {
      user.totalWithTaxOrdersPendingAmount = (user.totalWithTaxOrdersPendingAmount || 0) + pendingAmountDifference;
    }
    else if (taxTypeForPayment === "withoutTax") {
      user.totalWithoutTaxOrdersPendingAmount = (user.totalWithoutTaxOrdersPendingAmount || 0) + pendingAmountDifference;
    }
    await user.save();

    const paymentsToUpdate = await Payment.find({
      orderId: order.orderId,
      taxType: taxTypeForPayment === "withTax" ? "withTax" : "withoutTax"
    });
    // Update related payments ordersPendingAmount
    if (pendingAmountDifference !== 0) {
      for (const payment of paymentsToUpdate) {
        if (payment.ordersPendingAmount !== undefined && payment.ordersPendingAmount !== null) {
          payment.ordersPendingAmount += pendingAmountDifference;
        }
        await payment.save();
      }
    }
    if (orderRemark) {
      paymentsToUpdate.forEach(async (payment) => {
        payment.remark = orderRemark;
        await payment.save();
      });
    }

    res.status(200).json({
      message: "Order updated successfully",
      order,
      success: true,
    });
  } catch (error) {
    console.error("Error updating order:", error);
    res.status(500).json({
      message: "Internal server error",
      error: error.message,
      success: false,
    });
  }
};

const getAllOrders = async (req, res) => {
  try {
    // Pagination parameters with defaults
    const page = parseInt(req.query.page) || 1;
    const limit = parseInt(req.query.limit) || 10;
    const skip = (page - 1) * limit;
    const searchTitle = req.query.searchTitle ? req.query.searchTitle.trim() : "";
    const startDate = req.query.startDate ? new Date(req.query.startDate) : null;
    const endDate = req.query.endDate ? new Date(req.query.endDate) : null;
    const taxType = req.query.taxType; // "withTax" | "withoutTax"
    const status = req.query.status; // "all" | "Pending" | "Approved" | "Delivered" etc.
    const orderCreatedBy = req.query.orderCreatedBy; // "all" | "admin" | "user" | "salesExecutive"
    const sort = req.query.sort || req.query.sortOrder || "desc"; // Default desc for newest orders first

    // Search query
    const matchStage = {};
    if (searchTitle) {
      matchStage.$or = [
        ...(mongoose.Types.ObjectId.isValid(searchTitle)
          ? [{ _id: new mongoose.Types.ObjectId(searchTitle) }]
          : []),
        { orderId: { $regex: searchTitle, $options: "i" } },
        { invoiceNo: { $regex: searchTitle, $options: "i" } },
        { "deliveryDetails.name": { $regex: searchTitle, $options: "i" } },
        { "deliveryDetails.email": { $regex: searchTitle, $options: "i" } },
        { "deliveryDetails.phone": { $regex: searchTitle, $options: "i" } },
        { "deliveryDetails.address": { $regex: searchTitle, $options: "i" } },
      ];
    }

    // Add tax type filtering
    if (taxType) {
      if (taxType === "withTax") {
        matchStage["products.withoutTax"] = false;
      } else if (taxType === "withoutTax") {
        matchStage["products.withoutTax"] = true;
      }
    }

    // Add orderCreatedBy filtering
    if (orderCreatedBy && orderCreatedBy !== "all") {
      matchStage.orderCreatedBy = orderCreatedBy;
    }

    // Flexible date filtering (checks date or createdAt, handles search $or conflict)
    let dateFilter = null;
    if (startDate && endDate) {
      const end = new Date(endDate);
      end.setHours(23, 59, 59, 999);
      dateFilter = { $gte: startDate, $lte: end };
    } else if (startDate) {
      dateFilter = { $gte: startDate };
    } else if (endDate) {
      const end = new Date(endDate);
      end.setHours(23, 59, 59, 999);
      dateFilter = { $lte: end };
    }

    if (dateFilter) {
      const dateOr = [
        { date: dateFilter },
        { createdAt: dateFilter }
      ];
      if (matchStage.$or) {
        matchStage.$and = [
          { $or: matchStage.$or },
          { $or: dateOr }
        ];
        delete matchStage.$or;
      } else {
        matchStage.$or = dateOr;
      }
    }

    // Clone matchStage for un-filtered status counts
    const statusCountsMatch = { ...matchStage };

    // Apply status filter if specified
    if (status && status !== "all") {
      matchStage.status = { $regex: new RegExp(`^${status}$`, "i") };
    }

    // Compute status counts, summary metrics, and total records in parallel
    const [statusAgg, summaryAgg, totalOrders] = await Promise.all([
      Order.aggregate([
        { $match: statusCountsMatch },
        { $group: { _id: { $toLower: "$status" }, count: { $sum: 1 } } },
      ]),
      Order.aggregate([
        { $match: matchStage },
        {
          $group: {
            _id: null,
            totalAmountSum: { $sum: { $ifNull: ["$totalAmount", 0] } },
            totalPaidSum: { $sum: { $ifNull: ["$paidAmount", 0] } },
            totalPendingSum: { $sum: { $ifNull: ["$pendingAmount", 0] } },
          },
        },
      ]),
      Order.countDocuments(matchStage),
    ]);

    // Format status counts object
    const totalAllCount = await Order.countDocuments(statusCountsMatch);
    const statusCounts = {
      all: totalAllCount,
      Pending: 0,
      Approved: 0,
      Delivered: 0,
      Completed: 0,
      Cancelled: 0,
    };
    statusAgg.forEach((item) => {
      if (item._id) {
        const key = item._id.toLowerCase();
        if (key.includes("pend")) statusCounts.Pending += item.count;
        else if (key.includes("appr")) statusCounts.Approved += item.count;
        else if (key.includes("deliv")) statusCounts.Delivered += item.count;
        else if (key.includes("comp")) statusCounts.Completed += item.count;
        else if (key.includes("canc")) statusCounts.Cancelled += item.count;
      }
    });

    const summary = {
      totalOrders,
      totalAmount: summaryAgg[0]?.totalAmountSum || 0,
      totalPaid: summaryAgg[0]?.totalPaidSum || 0,
      totalPending: summaryAgg[0]?.totalPendingSum || 0,
    };

    let query = [];
    query.push({ $match: matchStage });
    query.push({
      $lookup: {
        from: "users",
        localField: "userId",
        foreignField: "_id",
        as: "userDetails",
      },
    });
    query.push({
      $addFields: {
        isBlock: {
          $cond: {
            if: { $gt: [{ $size: "$userDetails" }, 0] },
            then: { $arrayElemAt: ["$userDetails.isBlock", 0] },
            else: false,
          },
        },
        itemsCount: { $size: { $ifNull: ["$products", []] } },
      },
    });

    query.push({
      $project: {
        userDetails: 0,
      },
    });

    const sortDirection = sort === "asc" ? 1 : -1;
    query.push({
      $addFields: {
        effectiveDate: { $ifNull: ["$date", "$createdAt"] }
      }
    });
    query.push({ $sort: { effectiveDate: sortDirection, createdAt: sortDirection, _id: sortDirection } });
    query.push({ $skip: skip });
    query.push({ $limit: limit });

    // Execute aggregation
    const orders = await Order.aggregate(query);

    // Total orders amount according to orders filtered on current page
    const totalOrdersAmountAfterFilter = orders
      .reduce((sum, order) => sum + (order.totalAmount || 0), 0)
      .toFixed(2);

    res.status(200).json({
      message: "Orders retrieved successfully",
      success: true,
      totalOrdersAmountAfterFilter,
      orders,
      totalOrders,
      totalPages: Math.ceil(totalOrders / limit) || 1,
      currentPage: page,
      limit,
      isNextPage: page * limit < totalOrders,
      isPreviousPage: page > 1,
      statusCounts,
      summary,
    });
  } catch (error) {
    console.log("Error retrieving orders:", error);
    res.status(500).json({
      message: "Internal server error",
      error: error.message,
      success: false,
    });
  }
};

const getAllDummyOrders = async (req, res) => {
  try {
    // Pagination parameters with defaults
    const page = parseInt(req.query.page) || 1;
    const limit = parseInt(req.query.limit) || 10;
    const skip = (page - 1) * limit;
    const searchTitle = req.query.searchTitle ? req.query.searchTitle.trim() : "";
    const startDate = req.query.startDate ? new Date(req.query.startDate) : null;
    const endDate = req.query.endDate ? new Date(req.query.endDate) : null;
    const status = req.query.status; // "all" | "pending" | "approved" | "rejected"
    const taxType = req.query.taxType; // "withTax" | "withoutTax"
    const sort = req.query.sort || req.query.sortOrder || "desc"; // Default desc for newest orders first

    // Search query
    const matchStage = {};
    if (searchTitle) {
      matchStage.$or = [
        { "deliveryDetails.name": { $regex: searchTitle, $options: "i" } },
        { "deliveryDetails.email": { $regex: searchTitle, $options: "i" } },
        { "deliveryDetails.phone": { $regex: searchTitle, $options: "i" } },
        { "deliveryDetails.address": { $regex: searchTitle, $options: "i" } },
      ];
    }

    // Tax type filtering if specified
    if (taxType && taxType !== "all") {
      matchStage.taxType = taxType;
    }

    // Flexible date filtering (checks date or createdAt, handles search $or conflict)
    let dateFilter = null;
    if (startDate && endDate) {
      const end = new Date(endDate);
      end.setHours(23, 59, 59, 999);
      dateFilter = { $gte: startDate, $lte: end };
    } else if (startDate) {
      dateFilter = { $gte: startDate };
    } else if (endDate) {
      const end = new Date(endDate);
      end.setHours(23, 59, 59, 999);
      dateFilter = { $lte: end };
    }

    if (dateFilter) {
      const dateOr = [
        { date: dateFilter },
        { createdAt: dateFilter }
      ];
      if (matchStage.$or) {
        matchStage.$and = [
          { $or: matchStage.$or },
          { $or: dateOr }
        ];
        delete matchStage.$or;
      } else {
        matchStage.$or = dateOr;
      }
    }

    // Clone matchStage for un-filtered status counts
    const statusCountsMatch = { ...matchStage };

    // Apply status filter if specified
    if (status && status !== "all") {
      matchStage.status = { $regex: new RegExp(`^${status}$`, "i") };
    }

    // Compute status counts, summary metrics, and total records in parallel
    const [statusAgg, summaryAgg, totalOrders] = await Promise.all([
      DummyOrder.aggregate([
        { $match: statusCountsMatch },
        { $group: { _id: { $toLower: "$status" }, count: { $sum: 1 } } },
      ]),
      DummyOrder.aggregate([
        { $match: matchStage },
        {
          $group: {
            _id: null,
            totalAmountSum: { $sum: { $ifNull: ["$totalAmount", 0] } },
          },
        },
      ]),
      DummyOrder.countDocuments(matchStage),
    ]);

    const totalAllCount = await DummyOrder.countDocuments(statusCountsMatch);
    const statusCounts = {
      all: totalAllCount,
      Pending: 0,
      Approved: 0,
      Rejected: 0,
    };
    statusAgg.forEach((item) => {
      if (item._id) {
        const key = item._id.toLowerCase();
        if (key.includes("pend")) statusCounts.Pending += item.count;
        else if (key.includes("appr")) statusCounts.Approved += item.count;
        else if (key.includes("rej")) statusCounts.Rejected += item.count;
      }
    });

    const summary = {
      totalOrders,
      totalAmount: summaryAgg[0]?.totalAmountSum || 0,
      pendingCount: statusCounts.Pending,
      approvedCount: statusCounts.Approved,
      rejectedCount: statusCounts.Rejected,
    };

    let query = [];

    query.push({ $match: matchStage });
    query.push({
      $lookup: {
        from: "users",
        localField: "userId",
        foreignField: "_id",
        as: "userDetails",
      },
    });
    query.push({
      $addFields: {
        isBlock: {
          $cond: {
            if: { $gt: [{ $size: "$userDetails" }, 0] },
            then: { $arrayElemAt: ["$userDetails.isBlock", 0] },
            else: false, // Default to false if user not found
          },
        },
        itemsCount: { $size: { $ifNull: ["$products", []] } },
        "deliveryDetails.name": {
          $cond: {
            if: {
              $and: [
                { $ne: ["$deliveryDetails.name", null] },
                { $ne: ["$deliveryDetails.name", ""] },
              ],
            },
            then: "$deliveryDetails.name",
            else: {
              $cond: {
                if: { $gt: [{ $size: "$userDetails" }, 0] },
                then: {
                  $ifNull: [
                    { $arrayElemAt: ["$userDetails.fullName", 0] },
                    { $arrayElemAt: ["$userDetails.userId", 0] },
                  ],
                },
                else: "Customer",
              },
            },
          },
        },
      },
    });

    query.push({
      $project: {
        userDetails: 0, // Remove userDetails array
      },
    });

    // Sort orders (default desc for newest orders first)
    const sortDirection = sort === "asc" ? 1 : -1;
    query.push({
      $addFields: {
        effectiveDate: { $ifNull: ["$date", "$createdAt"] }
      }
    });
    query.push({ $sort: { effectiveDate: sortDirection, createdAt: sortDirection, _id: sortDirection } });
    query.push({ $skip: skip });
    query.push({ $limit: limit });

    query.push({
      $project: {
        _id: 1,
        date: 1,
        deliveryDetails: 1,
        totalAmount: 1,
        status: 1,
        isBlock: 1,
        totalProductsAmount: 1,
        paidAmount: 1,
        pendingAmount: 1,
        deliveryCharge: 1,
        userId: 1,
        createdAt: 1,
        itemsCount: 1,
        taxType: 1,
        paymentMode: 1,
        note: 1,
        orderRemark: 1,
      },
    });

    // Execute aggregation
    const orders = await DummyOrder.aggregate(query);

    // total orders amount according to orders filtered
    const totalOrdersAmountAfterFilter = orders
      .reduce((sum, order) => sum + (order.totalAmount || 0), 0)
      .toFixed(2);

    return res.status(200).json({
      message: "Dummy orders retrieved successfully",
      success: true,
      totalOrdersAmountAfterFilter,
      orders,
      totalOrders,
      totalPages: Math.ceil(totalOrders / limit) || 1,
      currentPage: page,
      limit,
      isNextPage: page * limit < totalOrders,
      isPreviousPage: page > 1,
      statusCounts,
      summary,
    });
  } catch (error) {
    console.error("Error retrieving Dummy orders:", error);
    return res.status(500).json({
      message: "Internal server error",
      error: error.message,
      success: false,
    });
  }
};

const deleteDummyOrder = async (req, res) => {
  try {
    const dummyOrderId = req.params.dummyOrderId

    if (!dummyOrderId) {
      return res.status(400).json({
        message: "dummyOrderId is required ",
        success: false,
      });
    }

     if (!mongoose.Types.ObjectId.isValid(dummyOrderId)) {
      return res.status(400).json({
        message: "Invalid dummyOrderId",
        success: false,
      });
    }

    let dummyOrder = await DummyOrder.findByIdAndDelete(dummyOrderId)

    if(!dummyOrder){
      return res.status(404).json({
        message: "Dummy order not found",
        success: false,
      });
    }

    res.status(200).json({
      dummyOrder,
      message:"Dummy order deleted succsessfully",
      success:true
    })
    
  }
  catch (error) {
    res.status(500).json({
      message: "Internal server error",
      error: error.message,
      success: false,
    });
  }

}


const getOrderById = async (req, res) => {
  try {
    const { orderId } = req.params;

    if (!mongoose.Types.ObjectId.isValid(orderId)) {
      return res.status(400).json({
        message: "Invalid orderId",
        success: false,
      });
    }

    let order = await Order.findById(orderId);

    if (!order) {
      const dummy = await DummyOrder.findById(orderId);
      if (dummy) {
        order = dummy;
      }
    }

    if (!order) {
      return res.status(404).json({
        message: "Order not found",
        success: false,
      });
    }

    // Get user's total pending amount
    const user = await User.findById(order.userId);
    if (!user) {
      return res.status(404).json({
        message: "User not found",
        success: false,
      });
    }

    let totalOrdersPendingAmount = 0;

    const firstProductWithoutTax = order.products && order.products[0] ? order.products[0].withoutTax : (order.taxType === "withoutTax");
    if (firstProductWithoutTax === true) {
      totalOrdersPendingAmount = user.totalWithoutTaxOrdersPendingAmount || 0;
    }
    else {
      totalOrdersPendingAmount = user.totalWithTaxOrdersPendingAmount || 0;
    }

    res.status(200).json({
      message: "Order retrieved successfully",
      success: true,
      order,
      totalOrdersPendingAmount,
    });
  } catch (error) {
    res.status(500).json({
      message: "Internal server error",
      error: error.message,
      success: false,
    });
  }
};

const getDummyOrderById = async (req, res) => {
  try {
    const {  dummyOrderId } = req.params;

    if (!mongoose.Types.ObjectId.isValid(dummyOrderId)) {
      return res.status(400).json({
        message: "Invalid orderId",
        success: false,
      });
    }

    const order = await DummyOrder.findById(dummyOrderId);

    if (!order) {
      return res.status(404).json({
        message: "Dummy order not found",
        success: false,
      });
    }

    // Get user's total pending amount
    const user = await User.findById(order.userId);
    if (!user) {
      return res.status(404).json({
        message: "User not found",
        success: false,
      });
    }

    let totalOrdersPendingAmount = 0;
    const isWithoutTax = order.products?.[0]?.withoutTax === true || order.taxType === "withoutTax";
    const totalWithTax = Number(user.totalWithTaxOrdersPendingAmount || 0);
    const totalWithoutTax = Number(user.totalWithoutTaxOrdersPendingAmount || 0);
    const orderPending = Number(order.pendingAmount || 0);

    const oldWithTaxPending = isWithoutTax
      ? totalWithTax
      : Math.max(0, Number((totalWithTax - orderPending).toFixed(2)));
    const oldWithoutTaxPending = isWithoutTax
      ? Math.max(0, Number((totalWithoutTax - orderPending).toFixed(2)))
      : totalWithoutTax;
    const oldOutstanding = isWithoutTax ? oldWithoutTaxPending : oldWithTaxPending;
    const totalOldOutstanding = Number((oldWithTaxPending + oldWithoutTaxPending).toFixed(2));
    const combinedCurrentOutstanding = Number((totalWithTax + totalWithoutTax).toFixed(2));

    if (!order.deliveryDetails || !order.deliveryDetails.name) {
      order.deliveryDetails = {
        ...(order.deliveryDetails ? (order.deliveryDetails.toObject ? order.deliveryDetails.toObject() : order.deliveryDetails) : {}),
        name: user.fullName || user.userId || "Customer",
        phone: order.deliveryDetails?.phone || user.phone || "",
        email: order.deliveryDetails?.email || user.email || "",
      };
    }

    let recentLedger = [];
    try {
      recentLedger = await Payment.find({
        $or: [
          { userId: user._id.toString() },
          { phoneNumber: user.phone },
        ],
      })
        .sort({ date: -1 })
        .limit(10)
        .lean();
    } catch (e) {
      console.warn("Failed to fetch recent ledger:", e.message);
    }

    return res.status(200).json({
      message: "Order retrieved successfully",
      success: true,
      order,
      customer: {
        _id: user._id,
        fullName: user.fullName,
        phone: user.phone,
        email: user.email,
        address: user.address,
      },
      totalOrdersPendingAmount: isWithoutTax ? totalWithoutTax : totalWithTax,
      totalWithTaxOrdersPendingAmount: totalWithTax,
      totalWithoutTaxOrdersPendingAmount: totalWithoutTax,
      combinedTotalPendingAmount: combinedCurrentOutstanding,
      oldOutstanding,
      oldWithTaxPending,
      oldWithoutTaxPending,
      totalOldOutstanding,
      recentLedger,
    });
  } catch (error) {
    res.status(500).json({
      message: "Internal server error",
      error: error.message,
      success: false,
    });
  }
};

const orderSummary = async (req, res) => {
  try {
    const { startDate, endDate, page = 1, limit = 10, taxType, searchCustomerName } = req.query;
    const skip = (parseInt(page) - 1) * parseInt(limit);

    // Build date filter
    let dateFilter = {};
    let nameFilterForUser = {};
    let matchStage = {};
    if (startDate || endDate) {
      dateFilter.date = {};
      if (startDate) {
        dateFilter.date = dateFilter.date || {};
        dateFilter.date.$gte = new Date(startDate);

        matchStage.date = matchStage.date || {};
        matchStage.date.$gte = new Date(startDate);
      }

      if (endDate) {
        const endDateTime = new Date(endDate);
        endDateTime.setHours(23, 59, 59, 999);

        dateFilter.date = dateFilter.date || {};
        dateFilter.date.$lte = endDateTime;

        matchStage.date = matchStage.date || {};
        matchStage.date.$lte = endDateTime;
      }
    }

    // Add tax type filtering
    if (taxType) {
      if (taxType === "withTax") {
        dateFilter["products.withoutTax"] = false;
      } else if (taxType === "withoutTax") {
        dateFilter["products.withoutTax"] = true;
      }
    }

    // Add customer name search
    if (searchCustomerName) {
      dateFilter["deliveryDetails.name"] = { $regex: searchCustomerName, $options: 'i' };
      nameFilterForUser = { fullName: { $regex: searchCustomerName, $options: 'i' } };
    }

    // Validate date filter
    if (startDate && endDate && new Date(startDate) > new Date(endDate)) {
      return res.status(400).json({
        message: "Invalid date range",
        success: false,
      });
    }

    // Get total orders count
    const totalOrders = await Order.countDocuments(dateFilter);

    // Get total amount received (paid amount) from orders
    const totalAmountReceived = await Order.aggregate([
      { $match: dateFilter },
      {
        $group: {
          _id: null,
          total: { $sum: { $round: ["$paidAmount", 2] } }
        }
      }
    ]);

    if (taxType) {
      matchStage.taxType = taxType; // Only add if taxType is provided
    }
    if (searchCustomerName) {
      matchStage.customerName = { $regex: searchCustomerName, $options: 'i' };
    }

    // Get total amount received from payments
    const totalPaymentsReceived = await Payment.aggregate([
      { $match: matchStage },
      {
        $group: {
          _id: null,
          total: { $sum: { $round: ["$paymentAmount", 2] } }
        }
      }
    ]);

    // Get total tax invoice amount (products with tax)
    const totalTaxInvoiceResult = await Order.aggregate([
      { $match: { ...dateFilter, "products.withoutTax": false } }, // Only orders where at least one product is with tax
      {
        $group: {
          _id: null,
          total: { $sum: { $round: ["$totalAmount", 2] } }
        }
      }
    ]);

    // Get total delivery memo amount (products without tax)
    const deliveryMemoResult = await Order.aggregate([
      { $match: { ...dateFilter, "products.withoutTax": true } }, // Only orders where at least one product is without tax
      {
        $group: {
          _id: null,
          total: { $sum: { $round: ["$totalAmount", 2] } }
        }
      }
    ]);

    // Get total pending amount
    const totalPendingAmount = await Order.aggregate([
      { $match: dateFilter },
      {
        $group: {
          _id: null,
          total: { $sum: { $round: ["$pendingAmount", 2] } }
        }
      }
    ]);


    // Determine the correct field based on taxType
    let pendingAmountField;
    if (taxType === "withTax") {
      pendingAmountField = "totalWithTaxOrdersPendingAmount";
    } else if (taxType === "withoutTax") {
      pendingAmountField = "totalWithoutTaxOrdersPendingAmount";
    }

    // Build aggregation pipeline dynamically
    // const totalUsersOrdersPending = await User.aggregate([
    //   {
    //     $match: {
    //       ...nameFilterForUser,
    //       [pendingAmountField]: { $gt: 0 }
    //     }
    //   },
    //   {
    //     $group: {
    //       _id: null,
    //       total: { $sum: { $round: [`$${pendingAmountField}`, 2] } }
    //     }
    //   }
    // ]);

    // find orders after filteration without skip and limit and project userId and date
    const ordersWithoutPagination = await Order.aggregate([
      { $match: dateFilter },
      { $project: { userId: 1, date: 1 } }
    ]);

    // calculate totalUsersOrdersPending from pendingAmountField field of users found ordersWithoutPagination
    const totalUsersOrdersPending = await User.aggregate([
      {
        $match: {
          _id: { $in: ordersWithoutPagination.map(order => order.userId) },
          ...nameFilterForUser,
          [pendingAmountField]: { $gt: 0 }
        }
      },
      {
        $group: {
          _id: null,
          total: { $sum: { $round: [`$${pendingAmountField}`, 2] } }
        }
      }
    ]);

    // Get paginated orders with detailed information
    const orders = await Order.aggregate([
      { $match: dateFilter },
      { $sort: { date: (req.query.sortOrder === "asc" || req.query.sort === "asc") ? 1 : -1, createdAt: (req.query.sortOrder === "asc" || req.query.sort === "asc") ? 1 : -1 } },
      { $skip: skip },
      { $limit: parseInt(limit) },
      {
        $project: {
          _id: 1,
          orderId: 1,
          date: 1,
          createdAt: 1,
          status: 1,
          totalAmount: { $round: ["$totalAmount", 2] },
          paidAmount: { $round: ["$paidAmount", 2] },
          pendingAmount: { $round: ["$pendingAmount", 2] },
          deliveryCharge: { $round: ["$deliveryCharge", 2] },
          deliveryDetails: 1,
          products: {
            $map: {
              input: "$products",
              as: "product",
              in: {
                name: "$$product.name",
                quantity: "$$product.quantity",
                price: { $round: ["$$product.price", 2] },
                totalAmount: {
                  $round: [
                    {
                      $multiply: [
                        "$$product.withoutTax" ? "$$product.totalAmountWithOutTax" : "$$product.totalAmountWithTax",
                        "$$product.quantity"
                      ]
                    },
                    2
                  ]
                },
                withoutTax: "$$product.withoutTax"
              }
            }
          }
        }
      }
    ]);

    // Calculate total amount received from both orders and payments
    const totalAmountFromOrders = totalAmountReceived[0]?.total || 0;
    const totalAmountFromPayments = totalPaymentsReceived[0]?.total || 0;
    const totalAmountReceivedCombined = totalAmountFromPayments;

    res.status(200).json({
      message: "Order summary retrieved successfully",
      success: true,
      summary: {
        totalOrdersProcessed: totalOrders,
        totalAmountReceived: totalAmountReceivedCombined,
        totalTaxInvoiceAmount: totalTaxInvoiceResult[0]?.total || 0,
        totalDeliveryMemoAmount: deliveryMemoResult[0]?.total || 0,
        totalPendingAmount: totalUsersOrdersPending[0]?.total || 0,
        dateRange: {
          startDate: startDate || null,
          endDate: endDate || null
        }
      },
      orders,
      totalOrders,
      totalPages: Math.ceil(totalOrders / parseInt(limit)),
      currentPage: parseInt(page),
      limit: parseInt(limit),
      isNextPage: page * parseInt(limit) < totalOrders,
      isPreviousPage: page > 1,
    });
  } catch (error) {
    console.error("Error in order summary:", error);
    res.status(500).json({
      message: "Internal server error",
      error: error.message,
      success: false,
    });
  }
};

// get orderSummaryById 
const viewOrderSummaryDetails = async (req, res) => {
  try {
    const { orderId } = req.params;

    // Validate order ID
    if (!orderId || !mongoose.Types.ObjectId.isValid(orderId)) {
      return res.status(400).json({
        message: "Valid Order ID is required",
        success: false,
      });
    }

    // Fetch the order with product population
    const order = await Order.findById(orderId)

    if (!order) {
      return res.status(404).json({
        message: "Order not found",
        success: false,
      });
    }

    // Prepare product details
    const productDetails = [];
    let totalWithTax = false;
    let totalWithoutTax = false;

    totalWithTax = order.products.some(product => product.withoutTax === false);
    totalWithoutTax = order.products.some(product => product.withoutTax === true);

    order.products.forEach((item, index) => {
      productDetails.push({
        "SR.No": index + 1,
        "Category": item.category || "Uncategorized",
        "Product Name": item.name || "Unknown Product",
        "Quantity": item.quantity,
        "Unit Price": item.withoutTax
          ? item.totalAmountWithOutTax
          : item.totalAmountWithTax,
        "Total Amount": item.withoutTax
          ? (item.totalAmountWithOutTax * item.quantity)
          : (item.totalAmountWithTax * item.quantity),
        "Discount": item.discount || 0,
      });
    });

    const paidAmount = order.paidAmount || 0;
    const pendingAmount = order.pendingAmount || 0;
    const totalAmount = order.totalAmount || 0;

    // Response formatting
    const response = {
      "Customer Name": order.deliveryDetails?.name || "Not provided",
      "Phone Number": order.deliveryDetails?.phone || "Not provided",
      "Address": order.deliveryDetails?.address || "Not provided",
      "Product Details": productDetails,
      "Total With Tax Amount": totalWithTax
        ? (order.products.reduce((sum, item) => sum + (item.totalAmountWithTax * item.quantity), 0) + order.deliveryCharge).toFixed(2)
        : "NA",
      "Total Without Tax Amount": totalWithoutTax
        ? (order.products.reduce((sum, item) => sum + (item.totalAmountWithOutTax * item.quantity), 0) + order.deliveryCharge).toFixed(2)
        : "NA",
      "Total Amount": totalAmount.toFixed(2),
      "Delivery Charge": order.deliveryCharge || 0,
      "Paid Amount": paidAmount.toFixed(2),
      "Pending Amount": pendingAmount.toFixed(2),
    };

    return res.status(200).json({
      message: "Order summary retrieved successfully",
      data: response,
      success: true,
    });
  } catch (error) {
    console.error("Error fetching order summary:", error);
    return res.status(500).json({
      message: "Internal server error",
      error: error.message,
      success: false,
    });
  }
};


// delete order by id
const deleteOrder = async (req, res) => {
  try {
    const { orderId } = req.params;

    if (!orderId) {
      return res.status(400).json({
        message: "OrderId is required",
        success: false,
      });
    }

    if (!mongoose.Types.ObjectId.isValid(orderId)) {
      return res.status(400).json({
        message: "Invalid orderId",
        success: false,
      });
    }

    // Find the order first to get user details
    const order = await Order.findById(orderId);
    if (!order) {
      return res.status(404).json({
        message: "Order not found",
        success: false,
      });
    }

    // Find the user
    const user = await User.findById(order.userId);
    if (!user) {
      return res.status(404).json({
        message: "User not found",
        success: false,
      });
    }

    // Update user's pending amounts based on order type
    if (order.products[0].withoutTax === false) {
      // For orders with tax
      user.totalWithTaxOrdersPendingAmount = Math.max(0, (user.totalWithTaxOrdersPendingAmount || 0) - (order.pendingAmount));
    } else if (order.products[0].withoutTax === true) {
      // For orders without tax
      user.totalWithoutTaxOrdersPendingAmount = Math.max(0, (user.totalWithoutTaxOrdersPendingAmount || 0) - order.pendingAmount);
    }

    // Save the updated user
    await user.save();

    // Delete all payments associated with this order

    const deletedPayments = await Payment.deleteMany({
      orderId: order.orderId
    });

    // Delete the order
    await Order.findByIdAndDelete(orderId);

    return res.status(200).json({
      message: "Order and associated payments deleted successfully",
      success: true,
    });
  } catch (error) {
    console.error("Error deleting order:", error);
    return res.status(500).json({
      message: "Internal server error",
      error: error.message,
      success: false,
    });
  }
};


const invoice = async (req, res) => {
  try {
    const { orderId } = req.params; // Extract orderId from request parameters
    const { withoutTax } = req.query;

    let order = null;

    // Validate MongoDB ObjectId for orderId
    if (mongoose.Types.ObjectId.isValid(orderId)) {
      order = await Order.findById(orderId).populate("userId");
      if (!order) {
        const dummy = await DummyOrder.findById(orderId).populate("userId");
        if (dummy) {
          order = dummy;
          if (!order.invoiceNo) {
            order.invoiceNo = dummy.dummyOrderId || `APP-${dummy._id.toString().slice(-6).toUpperCase()}`;
          }
          if (!order.orderId) {
            order.orderId = dummy.dummyOrderId || `APP-${dummy._id.toString().slice(-6).toUpperCase()}`;
          }
        }
      }
    }

    if (!order) {
      // Check if this identifier corresponds to a Supplier Order (by invoiceNumber, orderId, or _id)
      const query = [
        { invoiceNumber: orderId },
        { orderId: orderId },
      ];
      if (mongoose.Types.ObjectId.isValid(orderId)) {
        query.unshift({ _id: new mongoose.Types.ObjectId(orderId) });
      }

      const supplierOrder = await SupplierOrder.findOne({ $or: query })
        .populate("supplierId", "supplier_name supplier_Mobile supplier_address supplier_email gstNumber")
        .populate("products.productId", "category name model");

      if (supplierOrder) {
        const supplier = supplierOrder.supplierId;
        const userDetails = {
          name: supplierOrder.supplierName || supplier?.supplier_name || "N/A",
          phone: supplierOrder.supplierMobile || supplier?.supplier_Mobile || "N/A",
          email: supplierOrder.supplierEmail || supplier?.supplier_email || "N/A",
          address: supplierOrder.supplierAddress || supplier?.supplier_address || "N/A",
          gstNumber: supplierOrder.gstNumber || supplier?.gstNumber || "URP",
        };

        let calculatedSubtotal = 0;
        let calculatedTax = 0;
        const products = (supplierOrder.products || []).map((p) => {
          const qty = Number(p.quantity) || 1;
          const rate = Number(p.amount) || 0;
          const isNoTax = p.withoutTax === true;
          const taxPct = Number(p.taxPercentage) || 0;
          const lineTotal = Number(p.productsTotalAmount) || (qty * rate);

          let lineTax = 0;
          if (!isNoTax && taxPct > 0) {
            lineTax = Math.round(((lineTotal * taxPct) / 100) * 100) / 100;
          }

          calculatedSubtotal += lineTotal;
          calculatedTax += lineTax;

          const productRef = p.productId;
          const category = p.category || productRef?.category || "General";

          return {
            productId: productRef?._id || p.productId,
            productName: p.productName || productRef?.name || "Unknown Product",
            category,
            quantity: qty,
            amount: rate,
            taxPercentage: taxPct,
            taxAmount: lineTax,
            withoutTax: isNoTax,
            totalAmount: lineTotal + lineTax,
          };
        });

        const isAllWithoutTax = products.length > 0 ? products.every((p) => p.withoutTax) : false;
        const finalPrice = calculatedSubtotal;
        const taxAmount = isAllWithoutTax ? 0 : calculatedTax;
        const grandTotal = Number(supplierOrder.totalAmount) || (finalPrice + taxAmount);
        const paidAmount = Number(supplierOrder.amountPaid) || 0;
        const pendingAmount =
          Number(supplierOrder.outstandingAmount) !== undefined && !isNaN(Number(supplierOrder.outstandingAmount))
            ? Number(supplierOrder.outstandingAmount)
            : Math.max(0, grandTotal - paidAmount);

        const amountPaid =
          supplierOrder.paymentInstallments && supplierOrder.paymentInstallments.length > 0
            ? supplierOrder.paymentInstallments.map((inst, i) => ({
                amount: inst.amount,
                date: inst.date,
                mode: inst.mode || "Payment",
                remark: inst.remark || "",
              }))
            : paidAmount > 0
            ? [{ amount: paidAmount, date: supplierOrder.date || supplierOrder.createdAt }]
            : [];

        const result = {
          invoiceNo: supplierOrder.invoiceNumber || supplierOrder.orderId,
          orderId: supplierOrder.orderId,
          invoiceDate: supplierOrder.date || supplierOrder.createdAt,
          userDetails,
          products,
          finalPrice,
          taxAmount,
          totalAmount: grandTotal,
          amountPaid,
          pendingAmount,
          withoutTax: isAllWithoutTax,
          orderRemark: supplierOrder.orderRemark || "",
        };

        return res.status(200).json({
          message: "Supplier order invoice retrieved successfully",
          result,
          data: result,
          success: true,
        });
      }

      return res.status(404).json({
        message: "Order not found",
        success: false,
      });
    }

    // Fetch or use snapshotted Company Invoice Config
    let companyConfig;
    if (order.invoiceConfigSnapshot && order.invoiceConfigSnapshot.companyName) {
      companyConfig = order.invoiceConfigSnapshot;
    } else {
      companyConfig = await CompanyInvoiceConfig.findOne().lean();
      if (!companyConfig) {
        companyConfig = await CompanyInvoiceConfig.create(DEFAULT_CONFIG);
      }
      // Snapshot company config onto order so future updates in settings NEVER mutate past invoices!
      try {
        await Order.updateOne({ _id: order._id }, { $set: { invoiceConfigSnapshot: companyConfig } });
      } catch (snapErr) {
        // If not in orders collection, try dummyorders
        try {
          await DummyOrder.updateOne({ _id: order._id }, { $set: { invoiceConfigSnapshot: companyConfig } });
        } catch {}
      }
    }

    let producTotalAmount = 0;
    let taxAmount = 0;
    let totalBoxes = 0;
    let totalQuantity = 0;
    const products = [];

    const isNoTax =
      req.query.taxType === "withoutTax" ||
      withoutTax === "true" ||
      (withoutTax !== "false" && (order.withoutTax === true || order.taxType === "withoutTax"));

    const orderIsNoTax =
      order.withoutTax === true ||
      order.taxType === "withoutTax" ||
      (Array.isArray(order.products) &&
        order.products.length > 0 &&
        order.products.every((p) => p?.withoutTax === true));
    const isSameTaxMode = Boolean(orderIsNoTax) === Boolean(isNoTax);

    for (const product of order.products) {
      const qty = Number(product.quantity) || 1;
      const explicitAmount = Number(product.amount) || 0;
      const catalogRate =
        Number(isNoTax ? product.totalAmountWithOutTax : product.totalAmountWithTax) || 0;
      const rawLineTotal = Number(product.productsTotalAmount) || 0;

      let unitRate;
      if (isSameTaxMode) {
        if (rawLineTotal > 0 && qty > 0) {
          unitRate =
            explicitAmount > 0 && Math.abs(explicitAmount * qty - rawLineTotal) < 0.5
              ? explicitAmount
              : Number((rawLineTotal / qty).toFixed(2));
        } else if (explicitAmount > 0) {
          unitRate = explicitAmount;
        } else {
          unitRate = catalogRate;
        }
      } else {
        unitRate = catalogRate || explicitAmount;
      }

      const productFinalPrice =
        isSameTaxMode && rawLineTotal > 0
          ? rawLineTotal
          : Number((unitRate * qty).toFixed(2));
      const hsn = product.hsnCode || "8708";
      const boxCount = product.box || 1;

      producTotalAmount += productFinalPrice;
      totalBoxes += boxCount;
      totalQuantity += qty;
      taxAmount += (product.price || unitRate) * qty * ((product.tax || 0) / 100);

      products.push({
        productId: product.productId || "productId not found",
        productName: product.name || "Unknown Product",
        description: product.description || product.model || "",
        hsnCode: hsn,
        box: boxCount,
        quantity: qty,
        rate: unitRate,
        amount: unitRate,
        value: productFinalPrice,
        totalAmount: productFinalPrice,
        category: product.category || "General",
        tax: product.tax || 0,
        image: product.image || [],
      });
    }

    const userObj = order.userId || {};
    const userDetails = {
      name: userObj.fullName || order.deliveryDetails?.name || "Customer",
      contactPersonName: userObj.contactPersonName || null,
      phone: userObj.phone || order.deliveryDetails?.phone || "N/A",
      alternateNumber: userObj.alternateNumber || "",
      address: userObj.address || order.deliveryDetails?.address || "N/A",
      city: userObj.city || order.deliveryDetails?.city || "",
      pincode: userObj.pincode || order.deliveryDetails?.pincode || "",
      state: userObj.state || order.deliveryDetails?.state || "Maharashtra",
      stateCode: userObj.stateCode || "27",
      gstin: userObj.gstin || order.deliveryDetails?.gstin || "URP",
      email: userObj.email || order.deliveryDetails?.email || "",
    };

    const transportDetails = order.transportDetails || {
      transportName: "",
      transportMode: "Road",
      vehicleNo: "",
      reverseCharge: "No",
    };

    // Calculate GST Tax breakdown
    const taxableAmount = producTotalAmount;
    const isIntraState =
      !userDetails.state ||
      userDetails.state.toLowerCase() === "maharashtra" ||
      userDetails.stateCode === "27";

    let cgstRate = 0;
    let cgstAmount = 0;
    let sgstRate = 0;
    let sgstAmount = 0;
    let igstRate = 0;
    let igstAmount = 0;

    if (!isNoTax) {
      if (isIntraState) {
        cgstRate = 9;
        cgstAmount = Math.round(taxableAmount * 0.09 * 100) / 100;
        sgstRate = 9;
        sgstAmount = Math.round(taxableAmount * 0.09 * 100) / 100;
      } else {
        igstRate = 18;
        igstAmount = Math.round(taxableAmount * 0.18 * 100) / 100;
      }
    }

    const computedTaxAmount = isNoTax ? 0 : (cgstAmount + sgstAmount + igstAmount);
    const deliveryChargeVal = order.deliveryCharge || 0;
    const finalGrossAmount = taxableAmount + computedTaxAmount + deliveryChargeVal;

    const taxBreakdown = {
      taxableAmount: taxableAmount.toFixed(2),
      cgstRate,
      cgstAmount: cgstAmount.toFixed(2),
      sgstRate,
      sgstAmount: sgstAmount.toFixed(2),
      igstRate,
      igstAmount: igstAmount.toFixed(2),
      totalTaxAmount: computedTaxAmount.toFixed(2),
      totalAmountAfterTax: finalGrossAmount.toFixed(2),
      reverseCharge: transportDetails.reverseCharge || "No",
      deliveryCharge: deliveryChargeVal,
      totalBoxes,
      totalQuantity,
    };

    const result = {
      finalPrice: producTotalAmount.toFixed(2),
      taxAmount: computedTaxAmount.toFixed(2),
      totalAmount: finalGrossAmount.toFixed(2),
      amountPaid: order.payments || [],
      pendingAmount: Math.max(0, finalGrossAmount - (order.paidAmount || 0)).toFixed(2),
      deliveryCharge: deliveryChargeVal,
      products,
      userDetails,
      transportDetails,
      taxBreakdown,
      companyConfig,
      invoiceNo: order.invoiceNo,
      invoiceDate: order.date || order.createdAt,
      withoutTax: isNoTax,
      invoicePdfUrl: order.invoicePdfUrl || null,
      invoicePdfGenerated: Boolean(order.invoicePdfUrl),
      isCompanyConfigured: Boolean(companyConfig && companyConfig.isConfigured),
    };

    // Return the order details
    return res.status(200).json({
      message: "Order details retrieved successfully",
      result,
      success: true,
    });
  } catch (error) {
    console.error("Error fetching order details:", error);
    return res.status(500).json({
      message: "Internal server error",
      error: error.message,
      success: false,
    });
  }
};


/**
 * Stream/Download Generated GST Tax Invoice PDF for an existing Accepted Order.
 * Reuses persisted Cloudinary URL if already generated; otherwise generates, uploads & saves URL, then streams.
 */
const downloadInvoicePdf = async (req, res) => {
  try {
    const { orderId } = req.params;
    const {
      copyType = "Original",
      download = "false",
      withoutTax,
      forceRegenerate = "false",
      responseType = "pdf",
    } = req.query;

    let effectiveWithoutTax = withoutTax;
    if (req.query.taxType === "withoutTax") effectiveWithoutTax = "true";
    else if (req.query.taxType === "withTax") effectiveWithoutTax = "false";

    const isCustomerRequest =
      Boolean(req.baseUrl?.includes("/user")) ||
      req.query.audience === "customer" ||
      req.query.customerCopy === "true";

    const result = await ensureOrderInvoicePdf(orderId, {
      copyType: isCustomerRequest ? "Original" : copyType,
      withoutTax: effectiveWithoutTax,
      forceRegenerate: forceRegenerate === "true",
      customerCopy: isCustomerRequest,
    });

    const filename = `Invoice-${result.order?.invoiceNo || result.order?.orderId || orderId}.pdf`;
    if (responseType === "json") {
      return res.status(200).json({
        success: true,
        cached: result.cached,
        orderId: result.order?.orderId || orderId,
        invoiceNo: result.order?.invoiceNo || null,
        invoicePdfUrl: result.url || null,
        viewUrl: `/api/user/orders/invoice-pdf/${orderId}?download=false`,
        downloadUrl: `/api/user/orders/invoice-pdf/${orderId}?download=true`,
      });
    }

    const disposition = download === "true" ? "attachment" : "inline";
    res.setHeader("Content-Type", "application/pdf");
    res.setHeader("Content-Disposition", `${disposition}; filename="${filename}"`);
    if (result.url) res.setHeader("X-Pdf-Url", result.url);
    res.setHeader("X-Pdf-Cached", String(Boolean(result.cached)));
    return res.send(result.buffer);
  } catch (error) {
    console.error("Error generating invoice PDF:", error);
    const status = error.statusCode || 500;
    if (!res.headersSent) {
      return res.status(status).json({
        success: false,
        message: error.statusCode ? error.message : "Error generating PDF",
        error: error.message,
      });
    }
  }
};

/**
 * Manually Generate / Regenerate & Save Invoice PDF for an Accepted Order (Admin Action)
 */
const generateOrderInvoiceManual = async (req, res) => {
  try {
    const { orderId } = req.params;
    const copyType = req.body?.copyType || req.query?.copyType || "Original";
    const withoutTax = req.body?.withoutTax ?? req.query?.withoutTax;
    const forceRegenerate =
      req.body?.forceRegenerate === true || req.query?.forceRegenerate === "true";

    const result = await ensureOrderInvoicePdf(orderId, {
      copyType,
      withoutTax,
      forceRegenerate,
    });

    return res.status(200).json({
      success: true,
      cached: result.cached,
      message: result.cached
        ? "Invoice PDF already generated and retrieved."
        : "Invoice PDF generated and saved successfully.",
      data: {
        _id: result.order?._id || orderId,
        orderId: result.order?.orderId || orderId,
        invoiceNo: result.order?.invoiceNo || null,
        invoicePdfUrl: result.url || null,
        generatedAt: result.order?.invoicePdfGeneratedAt || new Date(),
      },
    });
  } catch (error) {
    console.error("Error generating order invoice manually:", error);
    return res.status(error.statusCode || 500).json({
      success: false,
      message: error.message || "Error generating order invoice PDF",
    });
  }
};

/**
 * Stream/Download Persisted Payment Slip PDF for an Approved Payment (paymentAmount > 0).
 * If already generated & saved, serves cached PDF; otherwise generates, saves URL & streams.
 */
const downloadOrViewPaymentSlipPdf = async (req, res) => {
  try {
    const { paymentId } = req.params;
    const {
      download = "false",
      forceRegenerate = "false",
      responseType = "pdf",
    } = req.query;

    const result = await ensurePaymentSlipPdf(paymentId, {
      forceRegenerate: forceRegenerate === "true",
    });

    const cleanReceipt = (result.receiptNo || paymentId).replace(/[^a-zA-Z0-9_-]/g, "_");
    const filename = `Payment-Slip-${cleanReceipt}.pdf`;

    if (responseType === "json") {
      return res.status(200).json({
        success: true,
        cached: result.cached,
        paymentId,
        receiptNo: result.receiptNo || null,
        paymentSlipUrl: result.url || null,
        viewUrl: `/api/user/orders/payment-slip/${paymentId}?download=false`,
        downloadUrl: `/api/user/orders/payment-slip/${paymentId}?download=true`,
      });
    }

    const disposition = download === "true" ? "attachment" : "inline";
    res.setHeader("Content-Type", "application/pdf");
    res.setHeader("Content-Disposition", `${disposition}; filename="${filename}"`);
    if (result.url) res.setHeader("X-Pdf-Url", result.url);
    res.setHeader("X-Pdf-Cached", String(Boolean(result.cached)));
    return res.send(result.buffer);
  } catch (error) {
    console.error("Error generating payment slip PDF:", error);
    const status = error.statusCode || 500;
    if (!res.headersSent) {
      return res.status(status).json({
        success: false,
        message: error.statusCode ? error.message : "Error generating payment slip PDF",
        error: error.message,
      });
    }
  }
};

/**
 * Get Editable Payment Slip Details for an Approved Payment (Admin Edit Modal)
 */
const getPaymentSlipDetails = async (req, res) => {
  try {
    const { paymentId } = req.params;
    const details = await getPaymentSlipEditableDetails(paymentId);
    return res.status(200).json({
      success: true,
      data: details,
    });
  } catch (error) {
    console.error("Error fetching editable payment slip details:", error);
    return res.status(error.statusCode || 500).json({
      success: false,
      message: error.message || "Error loading payment slip details",
    });
  }
};

/**
 * Update Payment Slip Overrides & Regenerate New Persisted PDF (Admin Edit & Generate)
 */
const updateAndGeneratePaymentSlip = async (req, res) => {
  try {
    const { paymentId } = req.params;
    const overrides = req.body?.slipData || req.body || {};

    const result = await ensurePaymentSlipPdf(paymentId, {
      forceRegenerate: true,
      overrides,
    });

    return res.status(200).json({
      success: true,
      message: "Payment slip updated & new PDF generated successfully!",
      data: {
        paymentId,
        receiptNo: result.receiptNo || null,
        paymentSlipUrl: result.url || null,
        generatedAt: result.payment?.paymentSlipGeneratedAt || new Date(),
        slipData: result.slipData || null,
      },
    });
  } catch (error) {
    console.error("Error updating & generating payment slip PDF:", error);
    return res.status(error.statusCode || 500).json({
      success: false,
      message: error.message || "Error updating & generating payment slip PDF",
    });
  }
};

/**
 * Manually Generate / Regenerate & Save Payment Slip PDF for an Approved Payment (Admin Action)
 */
const generatePaymentSlipManual = async (req, res) => {
  try {
    const { paymentId } = req.params;
    const forceRegenerate =
      req.body?.forceRegenerate === true || req.query?.forceRegenerate === "true";
    const overrides = req.body?.overrides || req.body?.slipData || null;

    const result = await ensurePaymentSlipPdf(paymentId, { forceRegenerate, overrides });

    return res.status(200).json({
      success: true,
      cached: result.cached,
      message: result.cached
        ? "Payment slip PDF already generated and retrieved."
        : "Payment slip PDF generated and saved successfully.",
      data: {
        paymentId,
        receiptNo: result.receiptNo || null,
        paymentSlipUrl: result.url || null,
        generatedAt: result.payment?.paymentSlipGeneratedAt || new Date(),
      },
    });
  } catch (error) {
    console.error("Error generating payment slip manually:", error);
    return res.status(error.statusCode || 500).json({
      success: false,
      message: error.message || "Error generating payment slip PDF",
    });
  }
};

/**
 * Stream/Download Sample Payment Slip PDF using Current Active Config
 */
const downloadSamplePaymentSlipPdf = async (req, res) => {
  try {
    const { download = "false" } = req.query;
    const companyConfig = await getOrSeedCompanyConfig();
    const prefix = companyConfig?.paymentSlipConfig?.receiptPrefix || "26-27 /";
    const sampleSlipData = {
      receiptNo: `${prefix} 001`.trim(),
      date: new Date().toISOString(),
      customerName: "SHRI BALAJI AUTOMOBILES (SAMPLE)",
      amountReceived: 5000,
      totalAmountDue: 15000,
      balanceDue: 10000,
      paymentMode: "Online",
      transactionId: "TRN2627001",
      referenceNumber: "UTR418920112233",
      channelName: companyConfig?.paymentSlipConfig?.defaultOnlineName || "HDFC Bank UPI",
    };

    const disposition = download === "true" ? "attachment" : "inline";
    res.setHeader("Content-Type", "application/pdf");
    res.setHeader("Content-Disposition", `${disposition}; filename="Sample-Payment-Slip.pdf"`);
    await buildPaymentSlipPdf({ companyConfig, slipData: sampleSlipData }, res);
  } catch (error) {
    console.error("Error generating sample payment slip PDF:", error);
    if (!res.headersSent) {
      return res.status(500).json({
        success: false,
        message: "Error generating sample payment slip PDF",
        error: error.message,
      });
    }
  }
};

/**
 * Generate Custom Payment Slip PDF On-the-Fly (Admin preview/custom override)
 */
const generateCustomPaymentSlipPdf = async (req, res) => {
  try {
    const { companyConfig: customConfig, slipData, download = "false" } = req.body || {};
    const companyConfig =
      customConfig && (customConfig.paymentSlipConfig || customConfig.companyName)
        ? customConfig
        : await getOrSeedCompanyConfig();

    const disposition = download === "true" ? "attachment" : "inline";
    res.setHeader("Content-Type", "application/pdf");
    res.setHeader("Content-Disposition", `${disposition}; filename="Custom-Payment-Slip.pdf"`);
    await buildPaymentSlipPdf({ companyConfig, slipData: slipData || {} }, res);
  } catch (error) {
    console.error("Error generating custom payment slip PDF:", error);
    if (!res.headersSent) {
      return res.status(500).json({
        success: false,
        message: "Error generating custom payment slip PDF",
        error: error.message,
      });
    }
  }
};

/**
 * Stream/Download Sample Dummy Invoice PDF with Current Active Settings
 */
const downloadSampleInvoicePdf = async (req, res) => {
  try {
    const { copyType = "Original", download = "false" } = req.query;

    let companyConfig = await CompanyInvoiceConfig.findOne().lean();
    if (!companyConfig) {
      companyConfig = DEFAULT_CONFIG;
    }

    const sampleOrderData = {
      orderId: "SAMPLE-ORD-001",
      invoiceNo: "SAMPLE-INV/2026/001",
      date: new Date().toISOString(),
      invoiceDate: new Date().toISOString(),
      withoutTax: false,
      deliveryCharge: 0,
      transportDetails: {
        transportName: "V-Trans India Ltd",
        transportMode: "Road",
        vehicleNo: "MH-31-AP-9901",
        reverseCharge: "No",
      },
      userDetails: {
        name: "SHRI BALAJI AUTOMOBILES (SAMPLE)",
        contactPersonName: "Rajesh Sharma",
        address: "Shop No. 12, Main Market, Itwari",
        phone: "9823012345",
        city: "Nagpur",
        pincode: "440002",
        state: "Maharashtra",
        stateCode: "27",
        gstin: "27AABCS1429B1ZB",
      },
      products: [
        {
          name: "Front Fork Oil 175ml (Castrol)",
          hsnCode: "8708",
          box: 2,
          quantity: 50,
          rate: 120,
          value: 6000,
        },
        {
          name: "Brake Shoe Kit - Hero Splendor",
          hsnCode: "8714",
          box: 5,
          quantity: 100,
          rate: 250,
          value: 25000,
        },
        {
          name: "Clutch Plate Assembly (Bajaj Pulsar 150)",
          hsnCode: "8708",
          box: 1,
          quantity: 20,
          rate: 380,
          value: 7600,
        },
      ],
    };

    const disposition = download === "true" ? "attachment" : "inline";
    res.setHeader("Content-Type", "application/pdf");
    res.setHeader("Content-Disposition", disposition + '; filename="Sample-GST-Invoice.pdf"');

    await buildInvoicePdf({ companyConfig, orderData: sampleOrderData, copyType }, res);
  } catch (error) {
    console.error("Error generating sample invoice PDF:", error);
    if (!res.headersSent) {
      return res.status(500).json({ success: false, message: "Error generating sample PDF", error: error.message });
    }
  }
};

/**
 * Generate PDF On-the-Fly for Custom / Edited Data
 */
const generateCustomInvoicePdf = async (req, res) => {
  try {
    const { companyConfig: customConfig, orderData, copyType = "Original", download = "false" } = req.body;

    let companyConfig = customConfig;
    if (!companyConfig || !companyConfig.companyName) {
      companyConfig = await CompanyInvoiceConfig.findOne().lean();
      if (!companyConfig) {
        companyConfig = DEFAULT_CONFIG;
      }
    }

    const disposition = download === "true" ? "attachment" : "inline";
    const filename = "Custom-Invoice-" + (orderData?.invoiceNo || Date.now()) + ".pdf";

    res.setHeader("Content-Type", "application/pdf");
    res.setHeader("Content-Disposition", disposition + '; filename="' + filename + '"');

    await buildInvoicePdf({ companyConfig, orderData: orderData || {}, copyType }, res);
  } catch (error) {
    console.error("Error generating custom invoice PDF:", error);
    if (!res.headersSent) {
      return res.status(500).json({ success: false, message: "Error generating PDF", error: error.message });
    }
  }
};

/**
 * Check if an Invoice Number is Unique or Already In Use
 */
const escapeInvoiceRegex = (str) => String(str).replace(/[.*+?^${}()|[\]\\]/g, (ch) => "\\" + ch);

const checkInvoiceNumber = async (req, res) => {
  try {
    const { invoiceNo, excludeOrderId } = req.query;

    if (!invoiceNo || !invoiceNo.trim()) {
      return res.status(400).json({
        success: false,
        message: "Invoice number is required for validation",
      });
    }

    const cleanInvoiceNo = invoiceNo.trim();
    const query = {
      invoiceNo: { $regex: new RegExp("^" + escapeInvoiceRegex(cleanInvoiceNo) + "$", "i") },
    };

    if (excludeOrderId && mongoose.Types.ObjectId.isValid(excludeOrderId)) {
      query._id = { $ne: new mongoose.Types.ObjectId(excludeOrderId) };
    }

    const existingOrder = await Order.findOne(query).select("invoiceNo orderId date userId").populate("userId", "fullName phone");

    if (existingOrder) {
      return res.status(200).json({
        success: true,
        isAvailable: false,
        message: "Invoice number is already assigned to Order #" + (existingOrder.orderId || existingOrder._id),
        existingOrder: {
          id: existingOrder._id,
          orderId: existingOrder.orderId,
          customer: existingOrder.userId?.fullName || "Customer",
          date: existingOrder.date,
        },
      });
    }

    return res.status(200).json({
      success: true,
      isAvailable: true,
      message: "Invoice number is available",
    });
  } catch (error) {
    console.error("Error checking invoice number:", error);
    return res.status(500).json({
      success: false,
      message: "Server error validating invoice number",
      error: error.message,
    });
  }
};

/**
 * Update Invoice Details of an Existing Order
 */
const updateInvoiceDetails = async (req, res) => {
  try {
    const { orderId } = req.params;
    const {
      invoiceNo,
      invoiceDate,
      transportDetails,
      deliveryDetails,
      products,
      deliveryCharge,
    } = req.body;

    if (!mongoose.Types.ObjectId.isValid(orderId)) {
      return res.status(400).json({ success: false, message: "Invalid orderId" });
    }

    const order = await Order.findById(orderId);
    if (!order) {
      return res.status(404).json({ success: false, message: "Order not found" });
    }

    // Uniqueness check for invoice number if changed
    if (invoiceNo && invoiceNo.trim() !== order.invoiceNo) {
      const cleanInvoiceNo = invoiceNo.trim();
      const existing = await Order.findOne({
        _id: { $ne: order._id },
        invoiceNo: { $regex: new RegExp("^" + escapeInvoiceRegex(cleanInvoiceNo) + "$", "i") },
      });

      if (existing) {
        return res.status(400).json({
          success: false,
          message: "Duplicate invoice number: " + cleanInvoiceNo + " is already assigned to Order #" + (existing.orderId || existing._id),
        });
      }
      order.invoiceNo = cleanInvoiceNo;
    }

    if (invoiceDate) {
      order.date = new Date(invoiceDate);
    }

    if (transportDetails && typeof transportDetails === "object") {
      order.transportDetails = {
        transportName: transportDetails.transportName || "",
        transportMode: transportDetails.transportMode || "Road",
        vehicleNo: transportDetails.vehicleNo || "",
        reverseCharge: transportDetails.reverseCharge || "No",
      };
    }

    if (deliveryDetails && typeof deliveryDetails === "object") {
      order.deliveryDetails = {
        name: deliveryDetails.name || order.deliveryDetails?.name || "",
        phone: deliveryDetails.phone || order.deliveryDetails?.phone || "",
        address: deliveryDetails.address || order.deliveryDetails?.address || "",
        city: deliveryDetails.city || order.deliveryDetails?.city || "Nagpur",
        pincode: deliveryDetails.pincode || order.deliveryDetails?.pincode || "",
        state: deliveryDetails.state || order.deliveryDetails?.state || "Maharashtra",
        stateCode: deliveryDetails.stateCode || order.deliveryDetails?.stateCode || "27",
        gstin: deliveryDetails.gstin || order.deliveryDetails?.gstin || "URP",
      };
    }

    if (typeof deliveryCharge === "number") {
      order.deliveryCharge = deliveryCharge;
    }

    if (Array.isArray(products) && products.length > 0) {
      const isNoTaxOrder =
        order.withoutTax === true ||
        order.taxType === "withoutTax" ||
        (Array.isArray(order.products) &&
          order.products.length > 0 &&
          order.products.every((item) => item?.withoutTax === true));

      let recalcTotal = 0;
      order.products = products.map((p) => {
        const qty = Number(p.quantity) || 1;
        const rate = Number(p.rate || p.amount || p.price || 0);
        const val = Number(p.value || p.productsTotalAmount || qty * rate);
        recalcTotal += val;

        return {
          productId: p.productId || (p._id ? p._id : new mongoose.Types.ObjectId()),
          name: p.name || p.productName || "Product",
          quantity: qty,
          amount: rate,
          productsTotalAmount: val,
          withoutTax: isNoTaxOrder,
          tax: isNoTaxOrder ? 0 : (Number(p.tax) || 18),
          hsnCode: p.hsnCode || "8708",
          box: Number(p.box) || 1,
        };
      });

      order.totalProductsAmount = Number(recalcTotal.toFixed(2));
      const taxVal = isNoTaxOrder ? 0 : Math.round(recalcTotal * 0.18 * 100) / 100;
      order.totalAmount = Number((recalcTotal + taxVal + (Number(order.deliveryCharge) || 0)).toFixed(2));
      order.pendingAmount = Math.max(0, Number((order.totalAmount - (Number(order.paidAmount) || 0)).toFixed(2)));
    }

    await order.save();

    // Regenerate persisted Invoice PDF so both Admin & Customer App serve the updated version
    let regeneratedPdf = null;
    try {
      regeneratedPdf = await ensureOrderInvoicePdf(order._id, { forceRegenerate: true });
    } catch (pdfErr) {
      console.warn("Regenerate order invoice PDF after edit skipped:", pdfErr.message);
    }

    const updatedOrder = (await Order.findById(order._id)) || order;

    return res.status(200).json({
      success: true,
      message: regeneratedPdf?.url
        ? "Invoice details updated & new PDF generated successfully!"
        : "Invoice details updated successfully",
      order: updatedOrder,
      invoicePdfUrl: regeneratedPdf?.url || updatedOrder.invoicePdfUrl || null,
    });
  } catch (error) {
    console.error("Error updating invoice details:", error);
    return res.status(500).json({
      success: false,
      message: "Internal server error updating invoice details",
      error: error.message,
    });
  }
};

/**
 * Create Standalone / Custom GST Invoice from Scratch
 */
const createCustomInvoice = async (req, res) => {
  try {
    const {
      customerId,
      customerDetails,
      invoiceNo: requestedInvoiceNo,
      invoiceDate,
      withoutTax = false,
      transportDetails,
      products = [],
      deliveryCharge = 0,
      note = "",
    } = req.body;

    // Generate or validate unique invoice number
    let invoiceNo = requestedInvoiceNo ? requestedInvoiceNo.trim() : null;
    if (invoiceNo) {
      const duplicate = await Order.findOne({
        invoiceNo: { $regex: new RegExp("^" + invoiceNo.replace(/[-[\]{}()*+?.,\\^$|String(cleanInvoiceNo).replace(/[.*+?^${}()|[\]\\]/g, (m) => "\\" + m) + "$", "i") },
      });
      if (duplicate) {
        return res.status(400).json({
          success: false,
          message: "Invoice number " + invoiceNo + " is already in use by Order #" + (duplicate.orderId || duplicate._id),
        });
      }
    } else {
      const year = new Date().getFullYear();
      const count = await Order.countDocuments();
      invoiceNo = "INV/" + year + "/" + String(count + 1).padStart(4, "0");
    }

    // Resolve or snapshot current company profile
    let companyConfig = await CompanyInvoiceConfig.findOne().lean();
    if (!companyConfig) {
      companyConfig = await CompanyInvoiceConfig.create(DEFAULT_CONFIG);
    }

    let targetUserId = customerId;
    if (!targetUserId || !mongoose.Types.ObjectId.isValid(targetUserId)) {
      const defaultUser = await User.findOne({ accountType: "customer" });
      if (defaultUser) {
        targetUserId = defaultUser._id;
      } else {
        targetUserId = new mongoose.Types.ObjectId();
      }
    }

    let totalProductsAmount = 0;
    const formattedProducts = products.map((p) => {
      const qty = Number(p.quantity) || 1;
      const rate = Number(p.rate || p.amount || p.price || 0);
      const val = Number(p.value || (qty * rate));
      totalProductsAmount += val;
      return {
        productId: p.productId || new mongoose.Types.ObjectId(),
        name: p.name || p.productName || "Custom Item",
        quantity: qty,
        amount: rate,
        productsTotalAmount: val,
        tax: withoutTax ? 0 : (Number(p.tax) || 18),
        hsnCode: p.hsnCode || "8708",
        box: Number(p.box) || 1,
        model: p.model || "",
      };
    });

    const isNoTax = Boolean(withoutTax);
    const taxAmt = isNoTax ? 0 : Math.round(totalProductsAmount * 0.18 * 100) / 100;
    const totalAmount = totalProductsAmount + taxAmt + (Number(deliveryCharge) || 0);

    const generatedOrderId = "ORD-" + Date.now().toString().slice(-6);

    const newOrder = new Order({
      orderId: generatedOrderId,
      invoiceNo,
      date: invoiceDate ? new Date(invoiceDate) : new Date(),
      userId: targetUserId,
      products: formattedProducts,
      totalProductsAmount,
      totalAmount,
      paidAmount: 0,
      pendingAmount: totalAmount,
      deliveryCharge: Number(deliveryCharge) || 0,
      withoutTax: isNoTax,
      taxType: isNoTax ? "withoutTax" : "withTax",
      orderCreatedBy: "admin",
      status: "Approved",
      note: note || "Custom GST Invoice created by Admin",
      invoiceConfigSnapshot: companyConfig,
      deliveryDetails: {
        name: customerDetails?.name || "Customer",
        phone: customerDetails?.phone || "",
        address: customerDetails?.address || "Address",
        city: customerDetails?.city || "Nagpur",
        pincode: customerDetails?.pincode || "440001",
        state: customerDetails?.state || "Maharashtra",
        stateCode: customerDetails?.stateCode || "27",
        gstin: customerDetails?.gstin || "URP",
      },
      transportDetails: {
        transportName: transportDetails?.transportName || "Local Transport",
        transportMode: transportDetails?.transportMode || "Road",
        vehicleNo: transportDetails?.vehicleNo || "",
        reverseCharge: transportDetails?.reverseCharge || "No",
      },
    });

    await newOrder.save();

    return res.status(201).json({
      success: true,
      message: "Custom invoice created successfully",
      order: newOrder,
    });
  } catch (error) {
    console.error("Error creating custom invoice:", error);
    return res.status(500).json({
      success: false,
      message: "Internal server error creating custom invoice",
      error: error.message,
    });
  }
};

const paymentHistory = async (req, res) => {
  try {
    const { userId } = req.params;
    const {
      type = "payment", // "payment" (default) | "order" | "all"
      searchTitle,
      search,
      q,
      taxType,
      startDate,
      endDate,
      status,
      page = 1,
      limit = 20,
      sort = "desc",
    } = req.query;

    const currentPage = parseInt(page) || 1;
    const pageSize = parseInt(limit) || 20;

    if (!userId || !String(userId).trim()) {
      return res.status(400).json({
        message: "Invalid userId",
        success: false,
      });
    }

    const cleanUserId = String(userId).trim();
    if (!mongoose.Types.ObjectId.isValid(cleanUserId) && (cleanUserId === "invalid-id" || cleanUserId.length < 3)) {
      return res.status(400).json({
        message: "Invalid userId",
        success: false,
      });
    }

    // Resolve user by ObjectId, userId, or phone
    let userExists = null;
    if (mongoose.Types.ObjectId.isValid(cleanUserId)) {
      userExists = await User.findById(cleanUserId);
    }
    if (!userExists) {
      userExists = await User.findOne({ userId: cleanUserId });
    }
    if (!userExists) {
      userExists = await User.findOne({ phone: cleanUserId });
    }

    if (!userExists) {
      return res.status(404).json({
        message: "User not found",
        success: false,
      });
    }

    const resolvedUserId = userExists._id;

    const getEffectiveTime = (p) => {
      const d = new Date(p.date || p.createdAt || Date.now());
      const c = new Date(p.createdAt || p.date || Date.now());
      const hasExplicitTime =
        d.getUTCHours() !== 0 ||
        d.getUTCMinutes() !== 0 ||
        d.getUTCSeconds() !== 0 ||
        d.getUTCMilliseconds() !== 0;

      if (hasExplicitTime) return d.getTime();
      return new Date(
        Date.UTC(
          d.getUTCFullYear(),
          d.getUTCMonth(),
          d.getUTCDate(),
          c.getUTCHours(),
          c.getUTCMinutes(),
          c.getUTCSeconds(),
          c.getUTCMilliseconds()
        )
      ).getTime();
    };

    // Find all payment records for this customer (matched by phone or fullName or customerId)
    const phoneFilter = userExists.phone ? [{ phoneNumber: userExists.phone }] : [];
    const nameFilter = userExists.fullName ? [{ customerName: userExists.fullName }] : [];
    const idFilter = [{ customerId: userExists._id }, { userId: userExists._id }];

    const allPayments = await Payment.find({
      $or: [...phoneFilter, ...nameFilter, ...idFilter],
    }).lean();

    // Sort chronologically (oldest to newest) to calculate accurate running balance
    allPayments.sort((a, b) => {
      const diff = getEffectiveTime(a) - getEffectiveTime(b);
      if (diff !== 0) return diff;
      return a._id.toString().localeCompare(b._id.toString());
    });

    // Populate order product details for order entries
    const orderIds = allPayments.map((p) => p.orderId).filter(Boolean);
    const ordersList = orderIds.length > 0
      ? await Order.find({ orderId: { $in: orderIds } }).select("orderId products status date createdAt invoiceNo deliveryDetails").lean()
      : [];
    const orderMap = {};
    ordersList.forEach((o) => {
      orderMap[o.orderId] = o;
    });

    let withTaxRunningBalance = 0;
    let withoutTaxRunningBalance = 0;
    let totalRunningBalance = 0;

    const allTransactions = allPayments.map((p) => {
      const orderAmt = Number(p.ordersPendingAmount || 0);
      const payAmt = Number(p.paymentAmount || 0);
      const netChange = orderAmt - payAmt;

      const prevTotalBalance = totalRunningBalance;
      const prevWithTaxBalance = withTaxRunningBalance;
      const prevWithoutTaxBalance = withoutTaxRunningBalance;

      if (p.taxType === "withTax") {
        withTaxRunningBalance += netChange;
      } else if (p.taxType === "withoutTax") {
        withoutTaxRunningBalance += netChange;
      }
      totalRunningBalance += netChange;

      const isAllTax = !taxType || taxType === "all";
      const currentTypeBalance = isAllTax
        ? totalRunningBalance
        : (taxType === "withoutTax" ? withoutTaxRunningBalance : withTaxRunningBalance);

      const previousTypeBalance = isAllTax
        ? prevTotalBalance
        : (taxType === "withoutTax" ? prevWithoutTaxBalance : prevWithTaxBalance);

      const matchedOrder = p.orderId ? orderMap[p.orderId] : null;

      const isPayment = payAmt > 0 && (!p.orderId || orderAmt === 0);
      const isPartialPayment = payAmt > 0 && p.orderId && orderAmt > 0;
      const displayTotalAmount = isPayment ? payAmt : orderAmt;

      const entryType = (isPayment || isPartialPayment) ? "CREDIT" : "DEBIT";
      const badgeText = (isPayment || isPartialPayment) ? "PAID" : "ORDER";
      const badgeLabel = (isPayment || isPartialPayment) ? "Paid" : "Order";
      const badgeColor = (isPayment || isPartialPayment) ? "green" : "orange";
      const sign = (isPayment || isPartialPayment) ? "-" : "+";
      const displaySign = sign;
      const displayAmount = `₹${formatIndianCurrency(displayTotalAmount)}`;
      const signedDisplayAmount = `${sign} ₹${formatIndianCurrency(displayTotalAmount)}`;

      let productsName = [];
      if (isPayment) {
        productsName = [{
          name: `Payment${p.paymentMode ? ` (${p.paymentMode})` : ""}`,
          id: p._id.toString(),
        }];
      } else if (matchedOrder && Array.isArray(matchedOrder.products) && matchedOrder.products.length > 0) {
        productsName = matchedOrder.products.map((prod) => ({
          name: prod.name || "Product",
          id: prod.productId || prod._id,
        }));
      } else {
        productsName = [{
          name: p.orderId ? `Order #${p.orderId}` : "Invoice / Order",
          id: p.orderId || p._id.toString(),
        }];
      }

      const txDate = p.date ? new Date(p.date) : new Date(p.createdAt || Date.now());

      let status = "Outstanding Payment";
      if (p.status === "Pending") {
        status = "Pending";
      } else if (p.status === "Rejected") {
        status = "Rejected";
      } else if (isPayment) {
        status = "Paid";
      } else if (matchedOrder && matchedOrder.status === "Completed") {
        status = "Payment Completed";
      } else if (orderAmt > 0 && payAmt >= orderAmt) {
        status = "Payment Completed";
      }

      const formattedTotalAmount = formatIndianCurrency(displayTotalAmount);
      const formattedPaymentAmount = formatIndianCurrency(payAmt);
      const formattedOrderTotalAmount = formatIndianCurrency(orderAmt);
      const formattedPreviousBalance = formatIndianCurrency(Math.max(0, Number(previousTypeBalance.toFixed(2))));
      const formattedBalanceRemaining = formatIndianCurrency(Math.max(0, Number(currentTypeBalance.toFixed(2))));
      const formattedTotalBalanceRemaining = formatIndianCurrency(Math.max(0, Number(totalRunningBalance.toFixed(2))));
      const txPaymentMode = payAmt > 0 ? (p.paymentMode || "Cash") : (matchedOrder?.paymentMode || "-");
      const slipMeta = buildPaymentSlipMeta(p);

      return {
        _id: p._id,
        paymentId: p._id,
        orderId: p.orderId || (isPayment ? "-" : `ORD-${p._id.toString().slice(-6).toUpperCase()}`),
        invoiceNo: matchedOrder?.invoiceNo || (p.orderId ? `INV-${p.orderId}` : "-"),
        type: isPayment || isPartialPayment ? "payment" : "order",
        entryType,
        badgeText,
        badgeLabel,
        badgeColor,
        sign,
        displaySign,
        displayAmount,
        formattedSignedAmount: displayAmount,
        signedDisplayAmount,
        orderTotalAmount: orderAmt,
        formattedOrderTotalAmount,
        paymentAmount: payAmt,
        formattedPaymentAmount,
        totalAmount: displayTotalAmount,
        formattedTotalAmount,
        amount: displayTotalAmount,
        formattedAmount: formattedTotalAmount,
        previousBalance: Math.max(0, Number(previousTypeBalance.toFixed(2))),
        formattedPreviousBalance,
        balanceRemaining: Math.max(0, Number(currentTypeBalance.toFixed(2))),
        formattedBalanceRemaining,
        totalBalanceRemaining: Math.max(0, Number(totalRunningBalance.toFixed(2))),
        formattedTotalBalanceRemaining,
        paymentMode: txPaymentMode,
        taxType: p.taxType || "withoutTax",
        remark: p.remark || "",
        status,
        approvalStatus: p.status || "Approved",
        proofImage: p.cashVoucherImage || p.chequeImage || p.upiScreenImage || null,
        ...slipMeta,
        productsName,
        productName: productsName?.[0]?.name || (isPayment ? `Payment (${txPaymentMode})` : "Order"),
        products: matchedOrder?.products || [],
        effectiveTime: getEffectiveTime(p),
        date: txDate.toLocaleDateString("en-GB", {
          day: "2-digit",
          month: "short",
          year: "numeric",
        }),
        createdAt: txDate,
        dateIso: txDate.toISOString(),
      };
    });

    // Apply taxType filter if specified
    let filtered = allTransactions;
    if (taxType && taxType !== "all") {
      filtered = filtered.filter((t) => t.taxType === taxType);
    }

    // Filter by type: by default in paymentHistory, return ONLY genuine payments (paymentAmount > 0)
    // This removes order debit records (where paymentAmount === 0) so orders are not mixed into payment history
    if (type === "payment") {
      filtered = filtered.filter((t) => t.type === "payment" || t.paymentAmount > 0);
    } else if (type === "order") {
      filtered = filtered.filter((t) => t.type === "order" || (t.orderTotalAmount > 0 && t.paymentAmount === 0));
    }

    // Apply status filter: pending, approved, completed, canceled / rejected, ordered, paid / payment, all
    if (status && status.toString().trim().toLowerCase() !== "all") {
      const st = status.toString().trim().toLowerCase();
      if (st === "pending") {
        filtered = filtered.filter((t) => (t.status || "").toLowerCase() === "pending" || (t.status || "").toLowerCase() === "outstanding payment");
      } else if (st === "approved") {
        filtered = filtered.filter((t) => (t.status || "").toLowerCase() === "approved" || (t.status || "").toLowerCase() === "paid");
      } else if (st === "completed" || st === "paid") {
        filtered = filtered.filter((t) => {
          const s = (t.status || "").toLowerCase();
          return s === "completed" || s === "payment completed" || s === "paid";
        });
      } else if (st === "canceled" || st === "cancelled" || st === "rejected") {
        filtered = filtered.filter((t) => {
          const s = (t.status || "").toLowerCase();
          return s === "canceled" || s === "cancelled" || s === "rejected";
        });
      } else if (st === "ordered") {
        filtered = filtered.filter((t) => t.type === "order");
      } else if (st === "payment") {
        filtered = filtered.filter((t) => t.type === "payment" || t.paymentAmount > 0);
      } else {
        filtered = filtered.filter((t) => (t.status || "").toLowerCase().includes(st));
      }
    }

    // Apply date range filter
    if (startDate || endDate) {
      if (startDate) {
        const start = new Date(startDate).getTime();
        filtered = filtered.filter((t) => t.effectiveTime >= start);
      }
      if (endDate) {
        const end = new Date(endDate);
        end.setHours(23, 59, 59, 999);
        filtered = filtered.filter((t) => t.effectiveTime <= end.getTime());
      }
    }

    // Apply search filter
    const searchTerm = (searchTitle || search || q || "").toString().trim().toLowerCase();
    if (searchTerm) {
      if (searchTerm === "outstanding") {
        filtered = filtered.filter((t) => t.type === "order" && t.status !== "Payment Completed");
      } else if (searchTerm === "completed") {
        filtered = filtered.filter((t) => t.status === "Payment Completed" || t.type === "payment" || t.status === "Paid");
      } else if (searchTerm === "payment") {
        filtered = filtered.filter((t) => t.type === "payment");
      } else {
        filtered = filtered.filter((t) => {
          const matchOrderId = t.orderId && t.orderId.toLowerCase().includes(searchTerm);
          const matchInvoice = t.invoiceNo && t.invoiceNo.toLowerCase().includes(searchTerm);
          const matchRemark = t.remark && t.remark.toLowerCase().includes(searchTerm);
          const matchMode = t.paymentMode && t.paymentMode.toLowerCase().includes(searchTerm);
          const matchStatus = t.status && t.status.toLowerCase().includes(searchTerm);
          const matchProducts = t.productsName && t.productsName.some((p) => p.name && p.name.toLowerCase().includes(searchTerm));
          const matchAmount = !isNaN(searchTerm) && (t.totalAmount === parseFloat(searchTerm) || t.paymentAmount === parseFloat(searchTerm));
          return matchOrderId || matchInvoice || matchRemark || matchMode || matchStatus || matchProducts || matchAmount;
        });
      }
    }

    // Apply sort (default: newest first; only asc/oldest sorts oldest-first)
    const rawHistorySort = (sort || req.query.sortOrder || req.query.sortBy || "desc").toString().trim().toLowerCase();
    const isHistoryAsc = rawHistorySort === "asc" || rawHistorySort === "oldest" || rawHistorySort === "1";
    if (isHistoryAsc) {
      filtered.sort((a, b) => (a.effectiveTime - b.effectiveTime) || a._id.toString().localeCompare(b._id.toString()));
    } else {
      filtered.sort((a, b) => (b.effectiveTime - a.effectiveTime) || b._id.toString().localeCompare(a._id.toString()));
    }

    const totalCount = filtered.length;
    const skip = (currentPage - 1) * pageSize;
    const paginated = filtered.slice(skip, skip + pageSize);

    const summary = {
      customerName: userExists.fullName || userExists.userId || "Customer",
      phoneNumber: userExists.phone || "",
      totalWithTaxOutstanding: Number((userExists.totalWithTaxOrdersPendingAmount || 0).toFixed(2)),
      formattedTotalWithTaxOutstanding: formatIndianCurrency(userExists.totalWithTaxOrdersPendingAmount || 0),
      totalWithoutTaxOutstanding: Number((userExists.totalWithoutTaxOrdersPendingAmount || 0).toFixed(2)),
      formattedTotalWithoutTaxOutstanding: formatIndianCurrency(userExists.totalWithoutTaxOrdersPendingAmount || 0),
      totalOutstandingBalance: Number(((userExists.totalWithTaxOrdersPendingAmount || 0) + (userExists.totalWithoutTaxOrdersPendingAmount || 0)).toFixed(2)),
      formattedTotalOutstandingBalance: formatIndianCurrency((userExists.totalWithTaxOrdersPendingAmount || 0) + (userExists.totalWithoutTaxOrdersPendingAmount || 0)),
      totalPaidAmount: Number(allTransactions.reduce((sum, t) => sum + (t.paymentAmount || 0), 0).toFixed(2)),
      formattedTotalPaidAmount: formatIndianCurrency(allTransactions.reduce((sum, t) => sum + (t.paymentAmount || 0), 0)),
      totalOrderAmount: Number(allTransactions.reduce((sum, t) => sum + (t.orderTotalAmount || 0), 0).toFixed(2)),
      formattedTotalOrderAmount: formatIndianCurrency(allTransactions.reduce((sum, t) => sum + (t.orderTotalAmount || 0), 0)),
      filteredTaxType: taxType || "all",
    };

    return res.status(200).json({
      message: "Payment history retrieved successfully",
      success: true,
      summary,
      payments: paginated,
      orders: paginated, // Backwards-compatible alias for existing app UI
      pagination: {
        currentPage,
        totalPages: Math.ceil(totalCount / pageSize) || 1,
        totalCount,
        pageSize,
        hasNextPage: currentPage * pageSize < totalCount,
        hasPrevPage: currentPage > 1,
      },
    });
  } catch (error) {
    console.error("Error in paymentHistory:", error);
    return res.status(500).json({
      message: "Internal server error",
      error: error.message,
      success: false,
    });
  }
};

const paymentSummary = async (req, res) => {
  try {
    const { userId } = req.params;
    const {
      type = "all", // "all" (default: complete ledger statement with debits & credits) | "payment" | "order"
      taxType,
      startDate,
      endDate,
      status,
      searchTitle,
      search,
      q,
      page = 1,
      limit = 50,
      sort = "desc",
    } = req.query;

    const currentPage = parseInt(page) || 1;
    const pageSize = parseInt(limit) || 50;

    if (!userId || !String(userId).trim()) {
      return res.status(400).json({
        message: "Valid userId is required",
        success: false,
      });
    }

    const cleanUserId = String(userId).trim();
    if (!mongoose.Types.ObjectId.isValid(cleanUserId) && (cleanUserId === "invalid-id" || cleanUserId.length < 3)) {
      return res.status(400).json({
        message: "Valid userId is required",
        success: false,
      });
    }

    let user = null;
    if (mongoose.Types.ObjectId.isValid(cleanUserId)) {
      user = await User.findById(cleanUserId);
    }
    if (!user) {
      user = await User.findOne({ userId: cleanUserId });
    }
    if (!user) {
      user = await User.findOne({ phone: cleanUserId });
    }

    if (!user) {
      return res.status(404).json({
        message: "User not found",
        success: false,
      });
    }

    const getEffectiveTime = (p) => {
      const d = new Date(p.date || p.createdAt || Date.now());
      const c = new Date(p.createdAt || p.date || Date.now());
      const hasExplicitTime =
        d.getUTCHours() !== 0 ||
        d.getUTCMinutes() !== 0 ||
        d.getUTCSeconds() !== 0 ||
        d.getUTCMilliseconds() !== 0;

      if (hasExplicitTime) return d.getTime();
      return new Date(
        Date.UTC(
          d.getUTCFullYear(),
          d.getUTCMonth(),
          d.getUTCDate(),
          c.getUTCHours(),
          c.getUTCMinutes(),
          c.getUTCSeconds(),
          c.getUTCMilliseconds()
        )
      ).getTime();
    };

    const phoneFilter = user.phone ? [{ phoneNumber: user.phone }] : [];
    const nameFilter = user.fullName ? [{ customerName: user.fullName }] : [];
    const idFilter = [{ customerId: user._id }, { userId: user._id }];

    const queryFilter = {
      $or: [...phoneFilter, ...nameFilter, ...idFilter],
    };
    if (taxType && taxType !== "all") {
      queryFilter.taxType = taxType;
    }

    const allPayments = await Payment.find(queryFilter).lean();

    allPayments.sort((a, b) => {
      const diff = getEffectiveTime(a) - getEffectiveTime(b);
      if (diff !== 0) return diff;
      return a._id.toString().localeCompare(b._id.toString());
    });

    const orderIds = allPayments.map((p) => p.orderId).filter(Boolean);
    const ordersList = orderIds.length > 0
      ? await Order.find({ orderId: { $in: orderIds } }).select("orderId products status date createdAt invoiceNo").lean()
      : [];
    const orderMap = {};
    ordersList.forEach((o) => {
      orderMap[o.orderId] = o;
    });

    let withTaxRunningBalance = 0;
    let withoutTaxRunningBalance = 0;
    let totalRunningBalance = 0;

    const ledger = allPayments.map((p, idx) => {
      const orderAmt = Number(p.ordersPendingAmount || 0);
      const payAmt = Number(p.paymentAmount || 0);
      const netChange = orderAmt - payAmt;

      const prevTotalBalance = totalRunningBalance;
      const prevWithTaxBalance = withTaxRunningBalance;
      const prevWithoutTaxBalance = withoutTaxRunningBalance;

      if (p.taxType === "withTax") {
        withTaxRunningBalance += netChange;
      } else if (p.taxType === "withoutTax") {
        withoutTaxRunningBalance += netChange;
      }
      totalRunningBalance += netChange;

      const isAllTax = !taxType || taxType === "all";
      const currentTypeBalance = isAllTax
        ? totalRunningBalance
        : (taxType === "withoutTax" ? withoutTaxRunningBalance : withTaxRunningBalance);

      const previousTypeBalance = isAllTax
        ? prevTotalBalance
        : (taxType === "withoutTax" ? prevWithoutTaxBalance : prevWithTaxBalance);

      const matchedOrder = p.orderId ? orderMap[p.orderId] : null;
      const isPayment = payAmt > 0 && (!p.orderId || orderAmt === 0);
      const isPartialPayment = payAmt > 0 && p.orderId && orderAmt > 0;
      const txPaymentMode = payAmt > 0 ? (p.paymentMode || "Cash") : (matchedOrder?.paymentMode || "-");
      const displayTotal = isPayment ? payAmt : orderAmt;

      const entryType = (isPayment || isPartialPayment) ? "CREDIT" : "DEBIT";
      const badgeText = (isPayment || isPartialPayment) ? "PAID" : "ORDER";
      const badgeLabel = (isPayment || isPartialPayment) ? "Paid" : "Order";
      const badgeColor = (isPayment || isPartialPayment) ? "green" : "orange";
      const sign = (isPayment || isPartialPayment) ? "-" : "+";
      const displaySign = sign;
      const displayAmount = `₹${formatIndianCurrency(displayTotal)}`;
      const signedDisplayAmount = `${sign} ₹${formatIndianCurrency(displayTotal)}`;

      let status = "Outstanding Payment";
      if (p.status === "Pending") {
        status = "Pending";
      } else if (p.status === "Rejected") {
        status = "Rejected";
      } else if (isPayment) {
        status = "Paid";
      } else if (matchedOrder && matchedOrder.status === "Completed") {
        status = "Payment Completed";
      } else if (orderAmt > 0 && payAmt >= orderAmt) {
        status = "Payment Completed";
      }
      const slipMeta = buildPaymentSlipMeta(p);

      const formattedOrderTotalAmount = formatIndianCurrency(orderAmt);
      const formattedPaymentAmount = formatIndianCurrency(payAmt);
      const formattedPreviousBalance = formatIndianCurrency(Math.max(0, Number(previousTypeBalance.toFixed(2))));
      const formattedBalanceRemaining = formatIndianCurrency(Math.max(0, Number(currentTypeBalance.toFixed(2))));
      const formattedTotalBalanceRemaining = formatIndianCurrency(Math.max(0, Number(totalRunningBalance.toFixed(2))));
      const formattedAmount = formatIndianCurrency(displayTotal);

      const txDate = p.date ? new Date(p.date) : new Date(p.createdAt || Date.now());

      let productsName = [];
      if (isPayment) {
        productsName = [{
          name: `Payment (${txPaymentMode})`,
          id: p._id.toString(),
        }];
      } else if (matchedOrder && Array.isArray(matchedOrder.products) && matchedOrder.products.length > 0) {
        productsName = matchedOrder.products.map((prod) => ({
          name: prod.name || "Product",
          id: prod.productId || prod._id,
        }));
      } else {
        productsName = [{
          name: p.orderId ? `Order #${p.orderId}` : "Invoice / Order",
          id: p.orderId || p._id.toString(),
        }];
      }

      return {
        srNo: idx + 1,
        _id: p._id,
        paymentId: p._id,
        date: txDate.toLocaleDateString("en-GB", {
          day: "2-digit",
          month: "short",
          year: "numeric",
        }),
        dateIso: txDate.toISOString(),
        effectiveTime: getEffectiveTime(p),
        orderId: p.orderId || (isPayment ? "-" : `ORD-${p._id.toString().slice(-6).toUpperCase()}`),
        invoiceNo: matchedOrder?.invoiceNo || (p.orderId ? `INV-${p.orderId}` : "-"),
        type: isPayment || isPartialPayment ? "payment" : "order",
        entryType,
        badgeText,
        badgeLabel,
        badgeColor,
        sign,
        displaySign,
        displayAmount,
        formattedSignedAmount: displayAmount,
        signedDisplayAmount,
        orderTotalAmount: orderAmt,
        formattedOrderTotalAmount,
        paymentAmount: payAmt,
        formattedPaymentAmount,
        totalAmount: displayTotal,
        amount: displayTotal,
        formattedAmount,
        previousBalance: Math.max(0, Number(previousTypeBalance.toFixed(2))),
        formattedPreviousBalance,
        balanceRemaining: Math.max(0, Number(currentTypeBalance.toFixed(2))),
        formattedBalanceRemaining,
        totalBalanceRemaining: Math.max(0, Number(totalRunningBalance.toFixed(2))),
        formattedTotalBalanceRemaining,
        paymentMode: txPaymentMode,
        remark: p.remark || "-",
        status,
        approvalStatus: p.status || "Approved",
        ...slipMeta,
        taxType: p.taxType || "withoutTax",
        products: matchedOrder?.products || [],
        productsName,
        productName: productsName?.[0]?.name || (isPayment ? `Payment (${txPaymentMode})` : "Order"),
      };
    });

    // Filter by type:
    // "all" (default): returns full ledger statement (both orders and payments)
    // "payment": returns only payments
    // "order": returns only orders
    let filtered = ledger;
    if (type === "payment") {
      filtered = ledger.filter((t) => t.type === "payment" || t.paymentAmount > 0);
    } else if (type === "order") {
      filtered = ledger.filter((t) => t.type === "order" || (t.orderTotalAmount > 0 && t.paymentAmount === 0));
    }

    // Apply status filter: pending, approved, completed, canceled / rejected, ordered, paid / payment, all
    if (status && status.toString().trim().toLowerCase() !== "all") {
      const st = status.toString().trim().toLowerCase();
      if (st === "pending") {
        filtered = filtered.filter((t) => (t.status || "").toLowerCase() === "pending" || (t.status || "").toLowerCase() === "outstanding payment");
      } else if (st === "approved") {
        filtered = filtered.filter((t) => (t.status || "").toLowerCase() === "approved" || (t.status || "").toLowerCase() === "paid");
      } else if (st === "completed" || st === "paid") {
        filtered = filtered.filter((t) => {
          const s = (t.status || "").toLowerCase();
          return s === "completed" || s === "payment completed" || s === "paid";
        });
      } else if (st === "canceled" || st === "cancelled" || st === "rejected") {
        filtered = filtered.filter((t) => {
          const s = (t.status || "").toLowerCase();
          return s === "canceled" || s === "cancelled" || s === "rejected";
        });
      } else if (st === "ordered") {
        filtered = filtered.filter((t) => t.type === "order");
      } else if (st === "payment") {
        filtered = filtered.filter((t) => t.type === "payment" || t.paymentAmount > 0);
      } else {
        filtered = filtered.filter((t) => (t.status || "").toLowerCase().includes(st));
      }
    }

    // Date filtering
    if (startDate || endDate) {
      if (startDate) {
        const start = new Date(startDate).getTime();
        filtered = filtered.filter((t) => t.effectiveTime >= start);
      }
      if (endDate) {
        const end = new Date(endDate);
        end.setHours(23, 59, 59, 999);
        filtered = filtered.filter((t) => t.effectiveTime <= end.getTime());
      }
    }

    // Apply search filter
    const searchTerm = (searchTitle || search || q || "").toString().trim().toLowerCase();
    if (searchTerm) {
      filtered = filtered.filter((t) => {
        const matchOrderId = t.orderId && t.orderId.toLowerCase().includes(searchTerm);
        const matchInvoice = t.invoiceNo && t.invoiceNo.toLowerCase().includes(searchTerm);
        const matchRemark = t.remark && t.remark.toLowerCase().includes(searchTerm);
        const matchMode = t.paymentMode && t.paymentMode.toLowerCase().includes(searchTerm);
        const matchStatus = t.status && t.status.toLowerCase().includes(searchTerm);
        const matchProducts = t.productsName && t.productsName.some((p) => p.name && p.name.toLowerCase().includes(searchTerm));
        const matchAmount = !isNaN(searchTerm) && (t.totalAmount === parseFloat(searchTerm) || t.paymentAmount === parseFloat(searchTerm));
        return matchOrderId || matchInvoice || matchRemark || matchMode || matchStatus || matchProducts || matchAmount;
      });
    }

    const rawSummarySort = (sort || req.query.sortOrder || req.query.sortBy || "desc").toString().trim().toLowerCase();
    const isSummaryAsc = rawSummarySort === "asc" || rawSummarySort === "oldest" || rawSummarySort === "1";
    const compareSummaryItems = (a, b) => {
      const diff = isSummaryAsc
        ? a.effectiveTime - b.effectiveTime
        : b.effectiveTime - a.effectiveTime;
      if (diff !== 0) return diff;
      return isSummaryAsc
        ? a._id.toString().localeCompare(b._id.toString())
        : b._id.toString().localeCompare(a._id.toString());
    };

    filtered.sort(compareSummaryItems);

    const totalTransactions = filtered.length;
    const skip = (currentPage - 1) * pageSize;
    const paginated = filtered.slice(skip, skip + pageSize).map((t, idx) => ({
      ...t,
      srNo: skip + idx + 1,
    }));

    const paymentsList = ledger
      .filter((t) => t.type === "payment" || t.paymentAmount > 0)
      .sort(compareSummaryItems)
      .slice(skip, skip + pageSize)
      .map((t, idx) => ({ ...t, srNo: skip + idx + 1 }));
    const ordersListEntries = ledger
      .filter((t) => t.type === "order" || (t.orderTotalAmount > 0 && t.paymentAmount === 0))
      .sort(compareSummaryItems)
      .slice(skip, skip + pageSize)
      .map((t, idx) => ({ ...t, srNo: skip + idx + 1 }));

    const sortedFullLedger = [...ledger]
      .sort(compareSummaryItems)
      .slice(skip, skip + pageSize)
      .map((t, idx) => ({ ...t, srNo: skip + idx + 1 }));

    const summary = {
      customerName: user.fullName || user.userId || "Customer",
      phoneNumber: user.phone || "",
      totalWithTaxOutstanding: Number((user.totalWithTaxOrdersPendingAmount || 0).toFixed(2)),
      formattedTotalWithTaxOutstanding: formatIndianCurrency(user.totalWithTaxOrdersPendingAmount || 0),
      totalWithoutTaxOutstanding: Number((user.totalWithoutTaxOrdersPendingAmount || 0).toFixed(2)),
      formattedTotalWithoutTaxOutstanding: formatIndianCurrency(user.totalWithoutTaxOrdersPendingAmount || 0),
      totalOutstandingBalance: Number(((user.totalWithTaxOrdersPendingAmount || 0) + (user.totalWithoutTaxOrdersPendingAmount || 0)).toFixed(2)),
      formattedTotalOutstandingBalance: formatIndianCurrency((user.totalWithTaxOrdersPendingAmount || 0) + (user.totalWithoutTaxOrdersPendingAmount || 0)),
      totalPaidAmount: Number(ledger.reduce((sum, t) => sum + (t.paymentAmount || 0), 0).toFixed(2)),
      formattedTotalPaidAmount: formatIndianCurrency(ledger.reduce((sum, t) => sum + (t.paymentAmount || 0), 0)),
      totalOrderAmount: Number(ledger.reduce((sum, t) => sum + (t.orderTotalAmount || 0), 0).toFixed(2)),
      formattedTotalOrderAmount: formatIndianCurrency(ledger.reduce((sum, t) => sum + (t.orderTotalAmount || 0), 0)),
      filteredTaxType: taxType || "all",
    };

    return res.status(200).json({
      message: "Customer payment statement / ledger retrieved successfully",
      success: true,
      summary,
      ledger: paginated,
      transactions: paginated,
      payments: paymentsList,
      orders: ordersListEntries,
      fullLedger: sortedFullLedger,
      pagination: {
        currentPage,
        totalPages: Math.ceil(totalTransactions / pageSize) || 1,
        totalTransactions,
        pageSize,
        hasNextPage: currentPage * pageSize < totalTransactions,
        hasPrevPage: currentPage > 1,
      },
    });
  } catch (error) {
    console.error("Error in paymentSummary:", error);
    return res.status(500).json({
      message: "Internal server error",
      error: error.message,
      success: false,
    });
  }
};

const downloadCustomerStatementPdf = async (req, res) => {
  try {
    const { userId } = req.params;
    const {
      taxType = "all",
      startDate,
      endDate,
      search,
      download = "true",
    } = req.query;

    if (!userId || !String(userId).trim()) {
      return res.status(400).json({
        message: "Valid userId is required",
        success: false,
      });
    }

    const cleanUserId = String(userId).trim();
    if (!mongoose.Types.ObjectId.isValid(cleanUserId) && (cleanUserId === "invalid-id" || cleanUserId.length < 3)) {
      return res.status(400).json({
        message: "Valid userId is required",
        success: false,
      });
    }

    let user = null;
    if (mongoose.Types.ObjectId.isValid(cleanUserId)) {
      user = await User.findById(cleanUserId);
    }
    if (!user) {
      user = await User.findOne({ userId: cleanUserId });
    }
    if (!user) {
      user = await User.findOne({ phone: cleanUserId });
    }

    if (!user) {
      return res.status(404).json({
        message: "Customer not found",
        success: false,
      });
    }

    // Resolve company config
    let companyConfig = await CompanyInvoiceConfig.findOne().lean();
    if (!companyConfig) {
      companyConfig = DEFAULT_CONFIG;
    }

    const getEffectiveTime = (p) => {
      const d = new Date(p.date || p.createdAt || Date.now());
      const c = new Date(p.createdAt || p.date || Date.now());
      const hasExplicitTime =
        d.getUTCHours() !== 0 ||
        d.getUTCMinutes() !== 0 ||
        d.getUTCSeconds() !== 0 ||
        d.getUTCMilliseconds() !== 0;

      if (hasExplicitTime) return d.getTime();
      return new Date(
        Date.UTC(
          d.getUTCFullYear(),
          d.getUTCMonth(),
          d.getUTCDate(),
          c.getUTCHours(),
          c.getUTCMinutes(),
          c.getUTCSeconds(),
          c.getUTCMilliseconds()
        )
      ).getTime();
    };

    const phoneFilter = user.phone ? [{ phoneNumber: user.phone }] : [];
    const nameFilter = user.fullName ? [{ customerName: user.fullName }] : [];
    const idFilter = [{ customerId: user._id }, { userId: user._id }];

    const queryFilter = {
      $or: [...phoneFilter, ...nameFilter, ...idFilter],
    };
    if (taxType && taxType !== "all") {
      queryFilter.taxType = taxType;
    }

    const allPayments = await Payment.find(queryFilter).lean();

    allPayments.sort((a, b) => {
      const diff = getEffectiveTime(a) - getEffectiveTime(b);
      if (diff !== 0) return diff;
      return a._id.toString().localeCompare(b._id.toString());
    });

    const orderIds = allPayments.map((p) => p.orderId).filter(Boolean);
    const ordersList = orderIds.length > 0
      ? await Order.find({ orderId: { $in: orderIds } }).select("orderId products status date createdAt invoiceNo").lean()
      : [];
    const orderMap = {};
    ordersList.forEach((o) => {
      orderMap[o.orderId] = o;
    });

    let withTaxRunningBalance = 0;
    let withoutTaxRunningBalance = 0;
    let totalRunningBalance = 0;

    let fullLedger = allPayments.map((p, idx) => {
      const orderAmt = Number(p.ordersPendingAmount || 0);
      const payAmt = Number(p.paymentAmount || 0);
      const netChange = orderAmt - payAmt;

      if (p.taxType === "withTax") {
        withTaxRunningBalance += netChange;
      } else if (p.taxType === "withoutTax") {
        withoutTaxRunningBalance += netChange;
      }
      totalRunningBalance += netChange;

      const isAllTax = !taxType || taxType === "all";
      const currentTypeBalance = isAllTax
        ? totalRunningBalance
        : (taxType === "withoutTax" ? withoutTaxRunningBalance : withTaxRunningBalance);

      const matchedOrder = p.orderId ? orderMap[p.orderId] : null;
      const isPayment = payAmt > 0 && (!p.orderId || orderAmt === 0);
      const isPartialPayment = payAmt > 0 && p.orderId && orderAmt > 0;
      const txPaymentMode = payAmt > 0 ? (p.paymentMode || "Cash") : (matchedOrder?.paymentMode || "-");
      const displayTotal = isPayment ? payAmt : orderAmt;

      const entryType = (isPayment || isPartialPayment) ? "CREDIT" : "DEBIT";
      const badgeText = (isPayment || isPartialPayment) ? "PAID" : "ORDER";
      const badgeLabel = (isPayment || isPartialPayment) ? "Paid" : "Order";
      const badgeColor = (isPayment || isPartialPayment) ? "green" : "orange";
      const sign = (isPayment || isPartialPayment) ? "-" : "+";

      let status = "Outstanding Payment";
      if (p.status === "Pending") {
        status = "Pending";
      } else if (p.status === "Rejected") {
        status = "Rejected";
      } else if (isPayment) {
        status = "Paid";
      } else if (matchedOrder && matchedOrder.status === "Completed") {
        status = "Payment Completed";
      } else if (orderAmt > 0 && payAmt >= orderAmt) {
        status = "Payment Completed";
      }
      const slipMeta = buildPaymentSlipMeta(p);

      const txDate = p.date ? new Date(p.date) : new Date(p.createdAt || Date.now());

      let productName = "Order";
      if (isPayment) {
        productName = `Payment (${txPaymentMode})`;
      } else if (matchedOrder && Array.isArray(matchedOrder.products) && matchedOrder.products[0]?.name) {
        productName = matchedOrder.products[0].name + (matchedOrder.products.length > 1 ? ` (+${matchedOrder.products.length - 1} items)` : "");
      } else if (p.orderId) {
        productName = `Order #${p.orderId}`;
      }

      return {
        srNo: idx + 1,
        _id: p._id,
        date: txDate.toLocaleDateString("en-GB", {
          day: "2-digit",
          month: "short",
          year: "numeric",
        }),
        effectiveTime: getEffectiveTime(p),
        orderId: p.orderId || (isPayment ? "-" : `ORD-${p._id.toString().slice(-6).toUpperCase()}`),
        invoiceNo: matchedOrder?.invoiceNo || (p.orderId ? `INV-${p.orderId}` : "-"),
        type: isPayment || isPartialPayment ? "payment" : "order",
        entryType,
        badgeText,
        badgeLabel,
        badgeColor,
        sign,
        displaySign: sign,
        displayAmount: `₹${formatIndianCurrency(displayTotal)}`,
        formattedSignedAmount: `₹${formatIndianCurrency(displayTotal)}`,
        signedDisplayAmount: `${sign} ₹${formatIndianCurrency(displayTotal)}`,
        orderTotalAmount: orderAmt,
        paymentAmount: payAmt,
        totalAmount: displayTotal,
        balanceRemaining: Math.max(0, Number(currentTypeBalance.toFixed(2))),
        paymentMode: txPaymentMode,
        status,
        taxType: p.taxType || "withoutTax",
        productName,
      };
    });

    // Apply date range filter
    if (startDate || endDate) {
      if (startDate) {
        const start = new Date(startDate).getTime();
        fullLedger = fullLedger.filter((t) => t.effectiveTime >= start);
      }
      if (endDate) {
        const end = new Date(endDate);
        end.setHours(23, 59, 59, 999);
        fullLedger = fullLedger.filter((t) => t.effectiveTime <= end.getTime());
      }
    }

    // Apply search filter
    if (search && search.trim()) {
      const term = search.trim().toLowerCase();
      fullLedger = fullLedger.filter((t) => {
        return (
          (t.orderId && t.orderId.toLowerCase().includes(term)) ||
          (t.invoiceNo && t.invoiceNo.toLowerCase().includes(term)) ||
          (t.productName && t.productName.toLowerCase().includes(term)) ||
          (t.paymentMode && t.paymentMode.toLowerCase().includes(term)) ||
          (t.status && t.status.toLowerCase().includes(term))
        );
      });
    }

    const summary = {
      totalOutstandingBalance: Number(((user.totalWithTaxOrdersPendingAmount || 0) + (user.totalWithoutTaxOrdersPendingAmount || 0)).toFixed(2)),
      formattedTotalOutstandingBalance: formatIndianCurrency((user.totalWithTaxOrdersPendingAmount || 0) + (user.totalWithoutTaxOrdersPendingAmount || 0)),
      totalPaidAmount: Number(fullLedger.reduce((sum, t) => sum + (t.paymentAmount || 0), 0).toFixed(2)),
      formattedTotalPaidAmount: formatIndianCurrency(fullLedger.reduce((sum, t) => sum + (t.paymentAmount || 0), 0)),
      totalOrderAmount: Number(fullLedger.reduce((sum, t) => sum + (t.orderTotalAmount || 0), 0).toFixed(2)),
      formattedTotalOrderAmount: formatIndianCurrency(fullLedger.reduce((sum, t) => sum + (t.orderTotalAmount || 0), 0)),
    };

    const cleanName = (user.fullName || user.userId || "Customer").replace(/[^a-zA-Z0-9_-]/g, "_");
    const filename = `Statement_${cleanName}_${new Date().toISOString().slice(0, 10)}.pdf`;
    const disposition = download === "false" ? "inline" : "attachment";

    res.setHeader("Content-Type", "application/pdf");
    res.setHeader("Content-Disposition", `${disposition}; filename="${filename}"`);

    await buildCustomerStatementPdf(
      {
        companyConfig,
        customer: user,
        summary,
        ledger: fullLedger,
        filters: { taxType, startDate, endDate },
      },
      res
    );
  } catch (error) {
    console.error("Error generating customer statement PDF:", error);
    if (!res.headersSent) {
      return res.status(500).json({
        message: "Error generating customer statement PDF",
        error: error.message,
        success: false,
      });
    }
  }
};

const paymentSlip = async (req, res) => {
  try {
    const { orderId } = req.params;

    // Validate MongoDB ObjectId for orderId
    if (!orderId || !mongoose.Types.ObjectId.isValid(orderId)) {
      return res.status(400).json({
        message: "Invalid orderId",
        success: false,
      });
    }

    // Fetch order details from Order collection, fallback to DummyOrder if unapproved
    let order = await Order.findById(orderId);
    if (!order) {
      order = await DummyOrder.findById(orderId);
    }

    if (!order) {
      return res.status(404).json({
        message: "Order not found",
        success: false,
      });
    }

    const user = await User.findById(order.userId);

    const data = {
      orderId: order._id,
      orderNumber: order.orderId || `APP-${order._id.toString().slice(-6).toUpperCase()}`,
      invoiceNo: order.invoiceNo || `INV-${order._id.toString().slice(-6).toUpperCase()}`,
      invoiceDate: order.date || order.createdAt || new Date(),
      status: order.status || "Pending",
      customer: {
        name: order.deliveryDetails?.name || user?.fullName || user?.userId || "Customer",
        phone: order.deliveryDetails?.phone || user?.phone || "",
        email: order.deliveryDetails?.email || user?.email || "",
        address: order.deliveryDetails?.address || user?.address || "",
      },
      products: (order.products || []).map((item) => {
        const itemAmount = Number((Number(item?.amount || item?.totalAmountWithTax) || 0).toFixed(2));
        const itemTotal = Number((Number(item?.productsTotalAmount || item?.total || (itemAmount * (item.quantity || 1))) || 0).toFixed(2));
        const fixedItemAmt = formatTwoDecimalString(itemAmount);
        const formattedItemAmt = formatIndianCurrency(itemAmount);
        const fixedItemTotal = formatTwoDecimalString(itemTotal);
        const formattedItemTotal = formatIndianCurrency(itemTotal);
        return {
          productId: item?.productId,
          name: item?.name || "Unknown Product",
          model: item?.model || "Unknown Model",
          quantity: item.quantity || 0,
          amount: fixedItemAmt,
          numericAmount: itemAmount,
          formattedAmount: formattedItemAmt,
          price: fixedItemAmt,
          numericPrice: itemAmount,
          formattedPrice: formattedItemAmt,
          tax: item?.tax || 0,
          discount: item?.discount || 0,
          total: fixedItemTotal,
          numericTotal: itemTotal,
          formattedTotal: formattedItemTotal,
          image: item?.image || [],
        };
      }),
      totalProducts: {
        count: (order.products || []).length,
        totalProductsAmount: formatTwoDecimalString(order.totalProductsAmount || (order.totalAmount - (order.deliveryCharge || 0))),
        numericTotalProductsAmount: Number((Number(order.totalProductsAmount || (order.totalAmount - (order.deliveryCharge || 0))) || 0).toFixed(2)),
        formattedTotalProductsAmount: formatIndianCurrency(order.totalProductsAmount || (order.totalAmount - (order.deliveryCharge || 0))),
      },
      deliveryCharge: formatTwoDecimalString(order.deliveryCharge || 0),
      numericDeliveryCharge: Number((Number(order.deliveryCharge) || 0).toFixed(2)),
      formattedDeliveryCharge: formatIndianCurrency(order.deliveryCharge || 0),
      totalAmount: formatTwoDecimalString(order.totalAmount || 0),
      numericTotalAmount: Number((Number(order.totalAmount) || 0).toFixed(2)),
      formattedTotalAmount: formatIndianCurrency(order.totalAmount || 0),
      paidAmount: formatTwoDecimalString(order.paidAmount || 0),
      numericPaidAmount: Number((Number(order.paidAmount) || 0).toFixed(2)),
      formattedPaidAmount: formatIndianCurrency(order.paidAmount || 0),
      pendingAmount: formatTwoDecimalString(order.pendingAmount || 0),
      numericPendingAmount: Number((Number(order.pendingAmount) || 0).toFixed(2)),
      formattedPendingAmount: formatIndianCurrency(order.pendingAmount || 0),
      paymentMode: order.paymentMode || "Cash",
    };

    return res.status(200).json({
      message: "Payment slip retrieved successfully",
      data,
      success: true,
    });
  } catch (error) {
    console.error("Error in paymentSlip:", error);
    return res.status(500).json({
      message: "Internal server error",
      error: error.message,
      success: false,
    });
  }
};

const getAllPaymentSlips = async (req, res) => {
  try {
    const { userId } = req.params;
    const {
      page = 1,
      limit = 10,
      searchTitle,
      search,
      q,
      startDate,
      endDate,
      status,
      taxType,
      sort = "desc",
    } = req.query;
    const currentPage = parseInt(page) || 1;
    const pageSize = parseInt(limit) || 10;
    const skip = (currentPage - 1) * pageSize;

    if (!userId || !String(userId).trim()) {
      return res.status(400).json({
        message: "Invalid userId",
        success: false,
      });
    }

    const cleanUserId = String(userId).trim();
    if (!mongoose.Types.ObjectId.isValid(cleanUserId) && (cleanUserId === "invalid-id" || cleanUserId.length < 3)) {
      return res.status(400).json({
        message: "Invalid userId",
        success: false,
      });
    }

    let userExists = null;
    if (mongoose.Types.ObjectId.isValid(cleanUserId)) {
      userExists = await User.findById(cleanUserId);
    }
    if (!userExists) {
      userExists = await User.findOne({ userId: cleanUserId });
    }
    if (!userExists) {
      userExists = await User.findOne({ phone: cleanUserId });
    }

    if (!userExists) {
      return res.status(200).json({
        message: "Payment slips retrieved successfully",
        paymentSlips: [],
        totalCount: 0,
        totalPages: 0,
        currentPage,
        pageSize,
        success: true,
      });
    }

    const resolvedUserId = userExists._id;

    // 1. Fetch confirmed orders
    const confirmedOrders = await Order.find({ userId: resolvedUserId })
      .select("invoiceNo orderId totalAmount paidAmount pendingAmount taxType paymentMode createdAt date deliveryDetails status products invoicePdfUrl")
      .lean();

    // 2. Fetch dummy orders
    const dummyOrders = await DummyOrder.find({
      userId: resolvedUserId,
      status: { $in: ["pending", "rejected"] },
    })
      .select("orderId totalAmount paidAmount pendingAmount taxType paymentMode createdAt date deliveryDetails status products")
      .lean();

    // 3. Fetch genuine payment slips from Payment collection
    const phoneFilter = userExists.phone ? [{ phoneNumber: userExists.phone }] : [];
    const nameFilter = userExists.fullName ? [{ customerName: userExists.fullName }] : [];
    const idFilter = [{ customerId: resolvedUserId }, { userId: resolvedUserId }];
    const paymentRecords = await Payment.find({
      $or: [...phoneFilter, ...nameFilter, ...idFilter],
    }).lean();

    const formattedSlips = [
      ...dummyOrders.map((o) => {
        const txDate = o.createdAt || o.date || new Date();
        const displayTotal = Number((Number(o.totalAmount) || 0).toFixed(2));
        const fixedTotal = formatTwoDecimalString(displayTotal);
        const formattedTotal = formatIndianCurrency(displayTotal);
        return {
          _id: o._id,
          slipId: o._id,
          type: "order",
          invoiceNo: `APP-${o._id.toString().slice(-6).toUpperCase()}`,
          orderId: `APP-${o._id.toString().slice(-6).toUpperCase()}`,
          totalAmount: fixedTotal,
          amount: fixedTotal,
          numericTotalAmount: displayTotal,
          numericAmount: displayTotal,
          formattedTotalAmount: formattedTotal,
          formattedAmount: formattedTotal,
          paymentMode: o.paymentMode || "Cash",
          taxType: o.taxType || "withoutTax",
          status: o.status === "pending" ? "Pending" : (o.status === "rejected" ? "Rejected" : (o.status === "approved" ? "Approved" : o.status)),
          hasInvoice: false,
          invoicePdfGenerated: false,
          invoicePdfUrl: null,
          proofImage: null,
          title: `Order APP-${o._id.toString().slice(-6).toUpperCase()}`,
          createdAt: txDate,
          date: new Date(txDate).toLocaleDateString("en-GB", {
            day: "2-digit",
            month: "short",
            year: "numeric",
          }),
        };
      }),
      ...confirmedOrders.map((o) => {
        const txDate = o.createdAt || o.date || new Date();
        const displayTotal = Number((Number(o.totalAmount) || 0).toFixed(2));
        const fixedTotal = formatTwoDecimalString(displayTotal);
        const formattedTotal = formatIndianCurrency(displayTotal);
        const invoiceEligible = isOrderEligibleForInvoice(o, false).ok;
        return {
          _id: o._id,
          slipId: o._id,
          type: "order",
          invoiceNo: o.invoiceNo || `ORD-${o._id.toString().slice(-6).toUpperCase()}`,
          orderId: o.orderId || `ORD-${o._id.toString().slice(-6).toUpperCase()}`,
          totalAmount: fixedTotal,
          amount: fixedTotal,
          numericTotalAmount: displayTotal,
          numericAmount: displayTotal,
          formattedTotalAmount: formattedTotal,
          formattedAmount: formattedTotal,
          paymentMode: o.paymentMode || "Cash",
          taxType: o.taxType || "withoutTax",
          status: o.status === "Pending" ? "Approved" : (o.status || "Approved"),
          hasInvoice: invoiceEligible,
          invoicePdfGenerated: Boolean(o.invoicePdfUrl),
          invoicePdfUrl: invoiceEligible ? o.invoicePdfUrl || null : null,
          invoiceViewUrl: invoiceEligible ? `/api/user/orders/invoice-pdf/${o._id}?download=false` : null,
          invoiceDownloadUrl: invoiceEligible ? `/api/user/orders/invoice-pdf/${o._id}?download=true` : null,
          proofImage: null,
          title: o.products?.[0]?.name ? `${o.products[0].name}${o.products.length > 1 ? ` (+${o.products.length - 1} items)` : ""}` : `Invoice ${o.invoiceNo || o.orderId}`,
          createdAt: txDate,
          date: new Date(txDate).toLocaleDateString("en-GB", {
            day: "2-digit",
            month: "short",
            year: "numeric",
          }),
        };
      }),
      ...paymentRecords
        .filter((p) => p.paymentAmount > 0 || p.cashVoucherImage || p.chequeImage || p.upiScreenImage)
        .map((p) => {
          const txDate = p.date || p.createdAt || new Date();
          const payAmt = Number((Number(p.paymentAmount) || 0).toFixed(2));
          const fixedPay = formatTwoDecimalString(payAmt);
          const formattedPay = formatIndianCurrency(payAmt);
          const proofImage = p.cashVoucherImage || p.chequeImage || p.upiScreenImage || null;
          const slipMeta = buildPaymentSlipMeta(p);
          return {
            _id: p._id,
            slipId: p._id,
            type: "payment",
            invoiceNo: p.orderId ? `INV-${p.orderId}` : "-",
            orderId: p.orderId || "-",
            totalAmount: fixedPay,
            amount: fixedPay,
            numericTotalAmount: payAmt,
            numericAmount: payAmt,
            formattedTotalAmount: formattedPay,
            formattedAmount: formattedPay,
            paymentAmount: fixedPay,
            numericPaymentAmount: payAmt,
            formattedPaymentAmount: formattedPay,
            paymentMode: p.paymentMode || "Online",
            taxType: p.taxType || "withoutTax",
            status: p.status === "Pending" ? "Pending" : (p.status === "Rejected" ? "Rejected" : "Paid"),
            proofImage,
            ...slipMeta,
            title: `Payment Receipt (${p.paymentMode || "Online"})`,
            createdAt: txDate,
            date: new Date(txDate).toLocaleDateString("en-GB", {
              day: "2-digit",
              month: "short",
              year: "numeric",
            }),
          };
        }),
    ];

    let filteredSlips = formattedSlips;

    // Apply date range filter
    if (startDate || endDate) {
      const start = startDate ? new Date(startDate).getTime() : null;
      let end = null;
      if (endDate) {
        const e = new Date(endDate);
        e.setHours(23, 59, 59, 999);
        end = e.getTime();
      }
      filteredSlips = filteredSlips.filter((s) => {
        const t = new Date(s.createdAt).getTime();
        if (start && t < start) return false;
        if (end && t > end) return false;
        return true;
      });
    }

    // Apply status filter: pending, approved, completed, canceled / rejected, all
    if (status && status.toString().trim().toLowerCase() !== "all") {
      const st = status.toString().trim().toLowerCase();
      if (st === "pending") {
        filteredSlips = filteredSlips.filter((s) => (s.status || "").toLowerCase() === "pending");
      } else if (st === "approved") {
        filteredSlips = filteredSlips.filter((s) => (s.status || "").toLowerCase() === "approved" || (s.status || "").toLowerCase() === "paid");
      } else if (st === "completed" || st === "paid") {
        filteredSlips = filteredSlips.filter((s) => {
          const stStr = (s.status || "").toLowerCase();
          return stStr === "completed" || stStr === "paid" || stStr === "payment completed";
        });
      } else if (st === "canceled" || st === "cancelled" || st === "rejected") {
        filteredSlips = filteredSlips.filter((s) => {
          const stStr = (s.status || "").toLowerCase();
          return stStr === "canceled" || stStr === "cancelled" || stStr === "rejected";
        });
      } else {
        filteredSlips = filteredSlips.filter((s) => (s.status || "").toLowerCase().includes(st));
      }
    }

    // Apply taxType filter if specified
    if (taxType && taxType.toString().trim().toLowerCase() !== "all") {
      filteredSlips = filteredSlips.filter((s) => (s.taxType || "withoutTax") === taxType);
    }

    // Apply search filter
    const searchTerm = (searchTitle || search || q || "").toString().trim().toLowerCase();
    if (searchTerm) {
      filteredSlips = filteredSlips.filter((s) => {
        const matchOrder = s.orderId && s.orderId.toLowerCase().includes(searchTerm);
        const matchInvoice = s.invoiceNo && s.invoiceNo.toLowerCase().includes(searchTerm);
        const matchTitle = s.title && s.title.toLowerCase().includes(searchTerm);
        const matchMode = s.paymentMode && s.paymentMode.toLowerCase().includes(searchTerm);
        const matchStatus = s.status && s.status.toLowerCase().includes(searchTerm);
        const matchAmount =
          s.totalAmount?.toString().toLowerCase().includes(searchTerm) ||
          s.numericTotalAmount?.toString().includes(searchTerm);
        return matchOrder || matchInvoice || matchTitle || matchMode || matchStatus || matchAmount;
      });
    }

    // Apply sort (default: newest first; only asc/oldest sorts oldest-first)
    const rawSlipSort = (sort || req.query.sortOrder || req.query.sortBy || "desc").toString().trim().toLowerCase();
    const isSlipAsc = rawSlipSort === "asc" || rawSlipSort === "oldest" || rawSlipSort === "1";
    if (isSlipAsc) {
      filteredSlips.sort((a, b) => new Date(a.createdAt) - new Date(b.createdAt));
    } else {
      filteredSlips.sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt));
    }

    const totalCount = filteredSlips.length;
    const paginatedSlips = filteredSlips.slice(skip, skip + pageSize);

    return res.status(200).json({
      message: "Payment slips retrieved successfully",
      paymentSlips: paginatedSlips,
      totalCount,
      totalPages: Math.ceil(totalCount / pageSize) || 1,
      currentPage,
      pageSize,
      hasNextPage: currentPage * pageSize < totalCount,
      hasPrevPage: currentPage > 1,
      success: true,
    });
  } catch (error) {
    console.error("Error fetching payment slips:", error);
    return res.status(500).json({
      message: "Internal server error",
      error: error.message,
      success: false,
    });
  }
};

const getProductFromOrderHistory = async (req, res) => {
  try {
    const { orderId, productId } = req.params;

    if (!orderId || !productId) {
      return res
        .status(400)
        .json({ message: "Order ID and Product ID are required." });
    }
    if (
      !mongoose.Types.ObjectId.isValid(orderId) ||
      !mongoose.Types.ObjectId.isValid(productId)
    ) {
      return res
        .status(400)
        .json({ success: false, message: "Invalid Product ID and order ID" });
    }

    // Find the order
    const order = await Order.findById(orderId).lean();
    if (!order) {
      return res.status(404).json({ message: "Order not found." });
    }

    // Check if product exists in order
    const productInOrder = order.products.find(
      (p) => p.productId.toString() === productId.toString()
    );
    if (!productInOrder) {
      return res
        .status(404)
        .json({ message: "Product not found in the specified order." });
    }

    // Fetch full product details
    const product = order.products.find(
      (p) => p.productId.toString() === productId.toString()
    );
    if (!product) {
      return res.status(404).json({ message: "Product not found." });
    }


    // Calculate discounted price
    const rawOriginalPrice = product.withoutTax
      ? (product.totalAmountWithOutTax || 0) + ((product.totalAmountWithOutTax || 0) * (product.discount || 0) / 100)
      : (product.totalAmountWithTax || 0) + ((product.totalAmountWithTax || 0) * (product.discount || 0) / 100);
    const numericOriginal = Number((Number(rawOriginalPrice) || 0).toFixed(2));
    const numericDiscounted = Number((Number(product.withoutTax ? product.totalAmountWithOutTax : product.totalAmountWithTax) || 0).toFixed(2));
    const numericDelivery = Number((Number(product.deliveryCharge) || 0).toFixed(2));

    // Prepare response
    const data = {
      _id: product._id,
      name: product.name,
      description: product.description,
      originalPrice: formatTwoDecimalString(numericOriginal),
      numericOriginalPrice: numericOriginal,
      formattedOriginalPrice: formatIndianCurrency(numericOriginal),
      discountedPrice: formatTwoDecimalString(numericDiscounted),
      numericDiscountedPrice: numericDiscounted,
      formattedDiscountedPrice: formatIndianCurrency(numericDiscounted),
      totalAmount: formatTwoDecimalString(numericDiscounted),
      numericTotalAmount: numericDiscounted,
      formattedTotalAmount: formatIndianCurrency(numericDiscounted),
      discountPercentage: product.discount,
      deliveryCharge: formatTwoDecimalString(numericDelivery),
      numericDeliveryCharge: numericDelivery,
      formattedDeliveryCharge: formatIndianCurrency(numericDelivery),
      image: product.image?.[0] || null,
      points: product.points,
      orderDeliveryDetails: { orderId: order.orderId || "Not provided", ...order.deliveryDetails },
      orderDate: order.createdAt,
    };

    return res.status(200).json({
      success: true,
      message: "Order product history fetched successfully.",
      productDetails: data,
    });
  } catch (error) {
    console.error("Error fetching product from order history:", error);
    return res.status(500).json({
      success: false,
      error: true,
      message: error.message,
    });
  }
};

const userOrderSummary = async (req, res) => {
  try {
    const { orderId } = req.params;

    // Validate Order ID
    if (!orderId || !mongoose.Types.ObjectId.isValid(orderId)) {
      return res.status(400).json({
        message: "Valid Order ID is required",
        success: false,
      });
    }

    // Get order with populated product details (checks Order first, then DummyOrder)
    let order = await Order.findById(orderId);
    if (!order) {
      order = await DummyOrder.findById(orderId);
    }

    if (!order) {
      return res.status(404).json({
        message: "Order not found",
        success: false,
      });
    }

    // Initialize required fields
    let totalProductPrice = 0;
    let totalItems = 0;
    const productDetails = [];

    order.products.forEach((item) => {

      if (!item) return;
      const itemPrice = Number((Number(item.withoutTax ? item.totalAmountWithOutTax : item.totalAmountWithTax) || 0).toFixed(2));
      totalProductPrice += itemPrice;

      productDetails.push({
        _id: item.productId,
        name: item.name || "Unknown Product",
        description: item.description || "",
        quantity: item.quantity || 0,
        price: formatTwoDecimalString(itemPrice),
        numericPrice: itemPrice,
        formattedPrice: formatIndianCurrency(itemPrice),
        image: item.image || null,
        points: item.points || 0,
        discount: item.discount || 0,
      });
    });

    const numericProductTotal = Number(totalProductPrice.toFixed(2));
    const numericDelivery = Number((Number(order.deliveryCharge) || 0).toFixed(2));
    const numericOrderTotal = Number((numericProductTotal + numericDelivery).toFixed(2));

    // Prepare response
    const response = {
      orderId: order._id,
      orderDate: order.createdAt.toDateString(),
      productDetails,
      totalItems: {
        count: productDetails.length,
        totalAmount: formatTwoDecimalString(numericProductTotal),
        numericTotalAmount: numericProductTotal,
        formattedTotalAmount: formatIndianCurrency(numericProductTotal),
      },
      deliveryCharges: formatTwoDecimalString(numericDelivery),
      numericDeliveryCharges: numericDelivery,
      formattedDeliveryCharges: formatIndianCurrency(numericDelivery),
      orderTotal: formatTwoDecimalString(numericOrderTotal),
      numericOrderTotal,
      formattedOrderTotal: formatIndianCurrency(numericOrderTotal),
      deliveryDetails: {
        name: order.deliveryDetails?.name || "Not provided",
        phone: order.deliveryDetails?.phone || "Not provided",
        address: order.deliveryDetails?.address || "Not provided",
        deliveryId: order.orderId || "Not provided",
      },
    };

    return res.status(200).json({
      message: "Order summary retrieved successfully",
      data: response,
      success: true,
    });
  } catch (error) {
    console.error("Error fetching order summary:", error);
    return res.status(500).json({
      message: "Internal server error",
      success: false,
      error: error.message,
    });
  }
};

//get overview of all orders for user

const getAllOrdersOverview = async (req, res) => {
  try {
    const userId = req.params.userId;
    const days = req.query.days || 30;
    if (!userId) {
      return res.status(400).json({ message: "User ID is required", success: false });

    }
    if (!mongoose.Types.ObjectId.isValid(userId)) {
      return res.status(400).json({ message: "Invalid User ID", success: false });

    }
    const startDate = new Date();
    startDate.setDate(startDate.getDate() - parseInt(days));
    const orders = await Order.find({ userId }).select("orderId orderDate status").lean();
    // orders will fetch by days 
    const data = await Order.aggregate([
      { $match: { userId: mongoose.Types.ObjectId.createFromHexString(userId) } },
      { $match: { createdAt: { $gte: startDate } } },
      { $sort: { createdAt: -1 } },
      {
        $group: {
          _id: null,
          totalPendingAmount: { $sum: "$pendingAmount" },
          orderHistory: {
            $push: {
              _id: "$_id",
              orderId: "$orderId",
              orderDate: { $dateToString: { format: "%Y-%m-%d", date: "$createdAt" } },
              status: "$status",
              products: {
                $map: {
                  input: "$products",
                  as: "product",
                  in: { _id: "$$product._id", name: "$$product.name" },
                },
              },
              totalAmount: "$totalAmount",
            },
          },
          paymentHistory: {
            $push: {
              _id: "$_id",
              orderId: "$orderId",
              orderDate: { $dateToString: { format: "%Y-%m-%d", date: "$createdAt" } },
              status: {
                $cond: {
                  if: { $eq: ["$status", "Completed"] },
                  then: "Payment Completed",
                  else: "Outstanding Payment",
                },
              },
              totalAmount: "$totalAmount",
              products: {
                $map: {
                  input: "$products",
                  as: "product",
                  in: { _id: "$$product._id", name: "$$product.name" },
                },
              },
            },
          },
          paymentSlips: {
            $push: {
              _id: "$_id",
              invoiceNo: "$invoiceNo",
              date: { $dateToString: { format: "%Y-%m-%d", date: "$createdAt" } },
            },
          },
        },
      },
      {
        $project: {
          _id: 0,
          totalPendingAmount: 1,
          orderHistory: 1,
          paymentHistory: 1,
          paymentSlips: 1,
        },
      },
    ]);


    const formattedOverview = (data || []).map((entry) => {
      const numericPending = Number((Number(entry.totalPendingAmount) || 0).toFixed(2));
      return {
        ...entry,
        totalPendingAmount: formatTwoDecimalString(numericPending),
        numericTotalPendingAmount: numericPending,
        formattedTotalPendingAmount: formatIndianCurrency(numericPending),
        orderHistory: (entry.orderHistory || []).map((o) => {
          const numericTotal = Number((Number(o.totalAmount) || 0).toFixed(2));
          return {
            ...o,
            totalAmount: formatTwoDecimalString(numericTotal),
            numericTotalAmount: numericTotal,
            formattedTotalAmount: formatIndianCurrency(numericTotal),
          };
        }),
        paymentHistory: (entry.paymentHistory || []).map((p) => {
          const numericTotal = Number((Number(p.totalAmount) || 0).toFixed(2));
          return {
            ...p,
            totalAmount: formatTwoDecimalString(numericTotal),
            numericTotalAmount: numericTotal,
            formattedTotalAmount: formatIndianCurrency(numericTotal),
          };
        }),
      };
    });

    return res.status(200).json({
      message: "Orders overview retrieved successfully",
      data: formattedOverview,
      success: true,
    });
  } catch (error) {
    console.error("Error fetching orders overview:", error);
    return res.status(500).json({
      message: "Internal server error",
      success: false,
      error: error.message,
    });
  }
}

const getUserOrderIds = async (req, res) => {
  try {
    const { userId } = req.params;

    // Validate userId
    if (!userId) {
      return res.status(400).json({
        message: "userId is required",
        success: false,
      });
    }

    if (!mongoose.Types.ObjectId.isValid(userId)) {
      return res.status(400).json({
        message: "Invalid userId",
        success: false,
      });
    }

    // Check if user exists
    const userExists = await User.findById(userId);
    if (!userExists) {
      return res.status(404).json({
        message: "User not found",
        success: false,
      });
    }

    // Get orders with only necessary fields
    const orders = await Order.find({ userId })
      .select('orderId')
      .sort({ createdAt: -1 })
      .lean();

    res.status(200).json({
      message: "User order IDs retrieved successfully",
      orders,
      success: true,
    });
  } catch (error) {
    console.error("Error fetching user order IDs:", error);
    res.status(500).json({
      message: "Internal server error",
      error: error.message,
      success: false,
    });
  }
};

// Add Order Payment
const addOrderPayment = async (req, res) => {
  try {
    const {
      customerName,
      phoneNumber,
      address,
      paymentAmount,
      paymentMode,
      withoutTax,
      remark,
      date
    } = req.body;

    // Validate required fields
    if (!customerName || !phoneNumber || !paymentAmount || !paymentMode || withoutTax === undefined) {
      return res.status(400).json({
        message: "Missing required fields: customerName, phoneNumber, paymentAmount, withoutTax and paymentMode",
        success: false,
      });
    }

    // Check if payment amount is valid
    if (paymentAmount <= 0) {
      return res.status(400).json({
        message: "Payment amount must be greater than 0",
        success: false,
      });
    }

    // Find the user by phone number
    const user = await User.findOne({ phone: phoneNumber });
    if (!user) {
      return res.status(404).json({
        message: "User not found with the provided phone number",
        success: false,
      });
    }

    // Check if payment amount exceeds total pending amount
    if (withoutTax === true) {
      if (paymentAmount > user.totalWithoutTaxOrdersPendingAmount) {
        return res.status(400).json({
          message: `Payment amount exceeds total pending amount of ${user.totalWithoutTaxOrdersPendingAmount}`,
          success: false,
        });
      }
    } else {
      if (paymentAmount > user.totalWithTaxOrdersPendingAmount) {
        return res.status(400).json({
          message: `Payment amount exceeds total pending amount of ${user.totalWithTaxOrdersPendingAmount}`,
          success: false,
        });
      }
    }

    // Create new payment
    const payment = new Payment({
      customerName,
      phoneNumber,
      address,
      paymentAmount,
      paymentMode,
      taxType: withoutTax ? "withoutTax" : "withTax",
      remark,
      date: date ? new Date(date) : new Date(),
    });

    // Save payment
    await payment.save();
    await maybeAutoGeneratePaymentSlipPdf(payment._id);

    // Update user's total pending amount
    if (withoutTax) {
      user.totalWithoutTaxOrdersPendingAmount = user.totalWithoutTaxOrdersPendingAmount - paymentAmount;
    } else {
      user.totalWithTaxOrdersPendingAmount = user.totalWithTaxOrdersPendingAmount - paymentAmount;
    }
    await user.save();

    const updatedPayment = (await Payment.findById(payment._id)) || payment;
    return res.status(201).json({
      message: "Payment added successfully",
      payment: updatedPayment,
      user,
      success: true,
    });
  } catch (error) {
    console.error("Error adding payment:", error);
    res.status(500).json({
      message: "Internal server error",
      error: error.message,
      success: false,
    });
  }
};

const addOrderWithTaxPayment = async (req, res) => {
  try {
    const {
      customerName,
      phoneNumber,
      address,
      paymentAmount,
      paymentMode,
      remark
    } = req.body;

    // Validate required fields
    if (!customerName || !phoneNumber || !paymentAmount || !paymentMode) {
      return res.status(400).json({
        message: "Missing required fields: customerName, phoneNumber, paymentAmount and paymentMode",
        success: false,
      });
    }

    // Check if payment amount is valid
    if (paymentAmount <= 0) {
      return res.status(400).json({
        message: "Payment amount must be greater than 0",
        success: false,
      });
    }

    // Find the user by phone number
    const user = await User.findOne({ phone: phoneNumber });
    if (!user) {
      return res.status(404).json({
        message: "User not found with the provided phone number",
        success: false,
      });
    }

    // Check if payment amount exceeds total pending amount
    if (paymentAmount > user.totalWithTaxOrdersPendingAmount) {
      return res.status(400).json({
        message: `Payment amount exceeds total pending amount of ${user.totalWithTaxOrdersPendingAmount}`,
        success: false,
      });
    }

    // Create new payment
    const payment = new Payment({
      customerName,
      phoneNumber,
      address,
      paymentAmount,
      paymentMode,
      taxType: "withTax",
      remark,
      date: new Date()
    });

    // Save payment
    await payment.save();
    await maybeAutoGeneratePaymentSlipPdf(payment._id);

    // Update user's total pending amount
    user.totalWithTaxOrdersPendingAmount = user.totalWithTaxOrdersPendingAmount - paymentAmount;
    await user.save();

    const updatedPayment = (await Payment.findById(payment._id)) || payment;
    return res.status(201).json({
      message: "With tax Payment added successfully",
      payment: updatedPayment,
      user,
      success: true,
    });
  } catch (error) {
    console.error("Error adding payment:", error);
    res.status(500).json({
      message: "Internal server error",
      error: error.message,
      success: false,
    });
  }
};

const addOrderWithoutTaxPayment = async (req, res) => {
  try {
    const {
      customerName,
      phoneNumber,
      address,
      paymentAmount,
      paymentMode,
      remark
    } = req.body;

    // Validate required fields
    if (!customerName || !phoneNumber || !paymentAmount || !paymentMode) {
      return res.status(400).json({
        message: "Missing required fields: customerName, phoneNumber, paymentAmount and paymentMode",
        success: false,
      });
    }

    // Check if payment amount is valid
    if (paymentAmount <= 0) {
      return res.status(400).json({
        message: "Payment amount must be greater than 0",
        success: false,
      });
    }

    // Find the user by phone number
    const user = await User.findOne({ phone: phoneNumber });
    if (!user) {
      return res.status(404).json({
        message: "User not found with the provided phone number",
        success: false,
      });
    }

    // Check if payment amount exceeds total pending amount
    if (paymentAmount > user.totalWithoutTaxOrdersPendingAmount) {
      return res.status(400).json({
        message: `Payment amount exceeds total pending amount of ${user.totalWithoutTaxOrdersPendingAmount}`,
        success: false,
      });
    }

    // Create new payment
    const payment = new Payment({
      customerName,
      phoneNumber,
      address,
      paymentAmount,
      paymentMode,
      taxType: "withoutTax",
      remark,
      date: new Date()
    });

    // Save payment
    await payment.save();
    await maybeAutoGeneratePaymentSlipPdf(payment._id);

    // Update user's total pending amount
    user.totalWithoutTaxOrdersPendingAmount = user.totalWithoutTaxOrdersPendingAmount - paymentAmount;
    await user.save();

    const updatedPayment = (await Payment.findById(payment._id)) || payment;
    return res.status(201).json({
      message: "Without tax Payment added successfully",
      payment: updatedPayment,
      user,
      success: true,
    });
  } catch (error) {
    console.error("Error adding payment:", error);
    res.status(500).json({
      message: "Internal server error",
      error: error.message,
      success: false,
    });
  }
};

// Get Particular Payment
const getParticularPayment = async (req, res) => {
  try {
    const { paymentId } = req.params;

    if (!mongoose.Types.ObjectId.isValid(paymentId)) {
      return res.status(400).json({
        message: "Invalid paymentId",
        success: false,
      });
    }

    const payment = await Payment.findById(paymentId);
    if (!payment) {
      return res.status(404).json({
        message: "Payment not found",
        success: false,
      });
    }

    res.status(200).json({
      message: "Payment retrieved successfully",
      payment,
      // orderDetails: {
      //   orderId: order.orderId,
      //   totalAmount: order.totalAmount,
      //   paidAmount: order.paidAmount,
      //   pendingAmount: order.pendingAmount,
      //   status: order.status
      // },
      success: true,
    });
  } catch (error) {
    console.error("Error fetching particular payment:", error);
    res.status(500).json({
      message: "Internal server error",
      error: error.message,
      success: false,
    });
  }
};

// Update Order Payment
// const updateOrderPayment = async (req, res) => {
//   try {
//     const { paymentId } = req.params;
//     const {
//       customerName,
//       phoneNumber,
//       address,
//       paymentAmount,
//       paymentMode,
//       remark
//     } = req.body;

//     if (!mongoose.Types.ObjectId.isValid(paymentId)) {
//       return res.status(400).json({
//         message: "Invalid paymentId",
//         success: false,
//       });
//     }

//     const payment = await Payment.findById(paymentId);
//     if (!payment) {
//       return res.status(404).json({
//         message: "Payment not found",
//         success: false,
//       });
//     }

//     // Find the user by phone number
//     const user = await User.findOne({ phone: payment.phoneNumber });
//     if (!user) {
//       return res.status(404).json({
//         message: "User not found",
//         success: false,
//       });
//     }

//     // If payment amount is being updated
//     if (paymentAmount) {
//       if (paymentAmount <= 0) {
//         return res.status(400).json({
//           message: "Payment amount must be greater than 0",
//           success: false,
//         });
//       }

//       // Calculate the difference in payment amount
//       const amountDifference = paymentAmount - payment.paymentAmount;

//       // Update user's total pending amount
//       user.totalOrdersPendingAmount = user.totalOrdersPendingAmount + amountDifference;
//       await user.save();

//       // Update payment amount
//       payment.paymentAmount = paymentAmount;
//     }

//     // Update other payment fields
//     if (customerName) payment.customerName = customerName;
//     if (phoneNumber) payment.phoneNumber = phoneNumber;
//     if (address) payment.address = address;
//     if (paymentMode) payment.paymentMode = paymentMode;
//     if (remark) payment.remark = remark;

//     await payment.save();

//     res.status(200).json({
//       message: "Payment updated successfully",
//       payment,
//       user,
//       success: true,
//     });
//   } catch (error) {
//     console.error("Error updating payment:", error);
//     res.status(500).json({
//       message: "Internal server error",
//       error: error.message,
//       success: false,
//     });
//   }
// };

// Delete Order Payment
const deleteOrderPayment = async (req, res) => {
  try {
    const { paymentId } = req.params;

    if (!mongoose.Types.ObjectId.isValid(paymentId)) {
      return res.status(400).json({
        message: "Invalid paymentId",
        success: false,
      });
    }

    const payment = await Payment.findById(paymentId);
    if (!payment) {
      return res.status(404).json({
        message: "Payment not found",
        success: false,
      });
    }

    // Find the user by phone number
    const user = await User.findOne({ phone: payment.phoneNumber });
    if (!user) {
      return res.status(404).json({
        message: "User not found",
        success: false,
      });
    }

    // Update user's total pending amount
    const amountToRevert = payment.paymentAmount || 0;

    if (amountToRevert > 0) {
      if (payment.taxType === "withTax") {
        if (user.totalWithTaxOrdersPendingAmount > 0) {
          const addable = Math.min(amountToRevert, user.totalWithTaxOrdersPendingAmount);
          user.totalWithTaxOrdersPendingAmount += addable;
        }
      } else {
        if (user.totalWithoutTaxOrdersPendingAmount > 0) {
          const addable = Math.min(amountToRevert, user.totalWithoutTaxOrdersPendingAmount);
          user.totalWithoutTaxOrdersPendingAmount += addable;
        }
      }
      await user.save();
    }

    // Decide whether to delete or just set paymentAmount to 0
    if (payment.ordersPendingAmount) {
      // Just update paymentAmount to 0
      payment.paymentAmount = 0;
      await payment.save();

      return res.status(200).json({
        message: "Payment amount set to 0 instead of deletion (ordersPendingAmount present)",
        user,
        updatedPayment: payment,
        success: true,
      });
    } else {
      // Delete the payment
      await Payment.findByIdAndDelete(paymentId);

      return res.status(200).json({
        message: "Payment deleted successfully",
        user,
        success: true,
      });
    }
  } catch (error) {
    console.error("Error deleting payment:", error);
    res.status(500).json({
      message: "Internal server error",
      error: error.message,
      success: false,
    });
  }
};


// Get Payment Modes
const getPaymentModes = async (req, res) => {
  try {
    const paymentModes = [
      {
        id: "cash",
        name: "Cash",
        description: "Payment made in cash"
      },
      {
        id: "online",
        name: "Online",
        description: "Payment made through online transfer"
      }
    ];

    res.status(200).json({
      message: "Payment modes retrieved successfully",
      paymentModes,
      success: true,
    });
  } catch (error) {
    console.error("Error fetching payment modes:", error);
    res.status(500).json({
      message: "Internal server error",
      error: error.message,
      success: false,
    });
  }
};

// Get All Payments
const getAllPayments = async (req, res) => {
  try {
    const page = parseInt(req.query.page) || 1;
    const limit = parseInt(req.query.limit) || 10;
    const skip = (page - 1) * limit;
    const { searchCustomerName } = req.query;

    // Build query
    const query = {};
    if (searchCustomerName) {
      query.customerName = { $regex: searchCustomerName, $options: 'i' };
    }

    // Get total count
    const totalPayments = await Payment.countDocuments(query);

    // Get paginated payments
    const payments = await Payment.find(query)
      .sort({ date: -1 })
      .skip(skip)
      .limit(limit);

    // Format response
    const formattedPayments = payments.map(payment => ({
      paymentId: payment._id,
      customerName: payment.customerName,
      phoneNumber: payment.phoneNumber,
      address: payment.address,
      paymentAmount: payment.paymentAmount,
      paymentMode: payment.paymentMode,
      remark: payment.remark || "",
      date: payment.date
    }));

    res.status(200).json({
      message: "All payments retrieved successfully",
      payments: formattedPayments,
      pagination: {
        totalPayments,
        totalPages: Math.ceil(totalPayments / limit),
        currentPage: page,
        limit,
        isNextPage: page * limit < totalPayments,
        isPreviousPage: page > 1
      },
      success: true,
    });
  } catch (error) {
    console.error("Error fetching all payments:", error);
    res.status(500).json({
      message: "Internal server error",
      error: error.message,
      success: false,
    });
  }
};

// Get all users from payments
const getAllUsersFromPayments = async (req, res) => {
  try {
    const { page = 1, limit = 10, search, taxType, startDate, endDate, customerType, status } = req.query;
    const currentPage = Number(page) || 1;
    const itemsPerPage = Number(limit) || 10;
    const skip = (currentPage - 1) * itemsPerPage;

    // Determine the correct field to use for pending amount based on taxType
    let pendingAmountField;
    if (!taxType) {
      return res.status(400).json({
        message: "taxType is required. Must be 'withTax' or 'withoutTax'.",
        success: false,
      });
    }
    if (taxType === "withTax") {
      pendingAmountField = "totalWithTaxOrdersPendingAmount";
    } else if (taxType === "withoutTax") {
      pendingAmountField = "totalWithoutTaxOrdersPendingAmount";
    }

    // Build query
    let query = {};

    // Search filter across fullName, phone, userId, and city
    if (search && search.trim()) {
      const s = search.trim();
      query.$or = [
        { fullName: { $regex: s, $options: 'i' } },
        { phone: { $regex: s, $options: 'i' } },
        { userId: { $regex: s, $options: 'i' } },
        { city: { $regex: s, $options: 'i' } }
      ];
    }

    // Date range filter based on customer onboarding / registration date
    if (startDate || endDate) {
      query.createdAt = {};
      if (startDate) {
        const s = new Date(startDate);
        s.setHours(0, 0, 0, 0);
        query.createdAt.$gte = s;
      }
      if (endDate) {
        const e = new Date(endDate);
        e.setHours(23, 59, 59, 999);
        query.createdAt.$lte = e;
      }
    }

    // Customer Type filter
    if (customerType && customerType.toLowerCase() !== "all") {
      query.customerType = { $regex: `^${customerType}$`, $options: 'i' };
    }

    // Status filter
    if (status && status.toLowerCase() !== "all") {
      if (status === "withDues") {
        query[pendingAmountField] = { $gt: 0 };
      } else if (status === "settled") {
        query[pendingAmountField] = { $lte: 0 };
      }
    }

    // Find users: sort all by pending amount descending, then paginate
    let allUsers = await User.aggregate([
      { $match: query },
      {
        $addFields: {
          sortPending: { $ifNull: [`$${pendingAmountField}`, 0] }
        }
      },
      { $sort: { sortPending: -1, createdAt: -1 } },
      {
        $project: {
          userId: 1,
          fullName: 1,
          phone: 1,
          email: 1,
          customerType: 1,
          city: 1,
          address: 1,
          createdAt: 1,
          [pendingAmountField]: 1
        }
      }
    ]);

    // Paginate in memory
    const users = allUsers.slice(skip, skip + itemsPerPage);

    // Format users with totalOrdersPendingAmount and calculate advance
    const formattedUsers = await Promise.all(users.map(async user => {
      const userPhone = user.phone || "";
      let totalPayments = 0;
      let totalOrdersPendingAmount = 0;

      if (userPhone) {
        const payments = await Payment.find({ phoneNumber: userPhone, taxType: taxType || "withTax" });
        payments.forEach(payment => {
          totalPayments += payment.paymentAmount || 0;
          if (payment.ordersPendingAmount !== undefined && payment.ordersPendingAmount !== null) {
            totalOrdersPendingAmount += payment.ordersPendingAmount;
          }
        });
      }

      const advanceAmount = totalPayments - totalOrdersPendingAmount;
      const displayName = user.fullName && user.fullName.trim() !== ""
        ? user.fullName.trim()
        : (user.userId && user.userId.trim() !== ""
          ? user.userId.trim()
          : (user.phone ? `Customer (${user.phone})` : "Unnamed Customer"));

      return {
        ...user,
        fullName: displayName,
        rawFullName: user.fullName || "",
        userId: user.userId || "",
        city: user.city || "",
        address: user.address || "",
        customerType: user.customerType || "Retailer",
        totalOrdersPendingAmount: user[pendingAmountField] || 0,
        totalAdvanceAmount: advanceAmount > 0 ? advanceAmount : 0
      };
    }));

    // Overall summary metrics across the base query (excluding status so cards remain consistent)
    const summaryQuery = { ...query };
    delete summaryQuery[pendingAmountField];

    const summaryAgg = await User.aggregate([
      { $match: summaryQuery },
      {
        $group: {
          _id: null,
          totalOutstandingSum: { $sum: { $ifNull: [`$${pendingAmountField}`, 0] } },
          customersWithDuesCount: {
            $sum: {
              $cond: [{ $gt: [{ $ifNull: [`$${pendingAmountField}`, 0] }, 0] }, 1, 0]
            }
          },
          settledAccountsCount: {
            $sum: {
              $cond: [{ $lte: [{ $ifNull: [`$${pendingAmountField}`, 0] }, 0] }, 1, 0]
            }
          },
          totalCustomersCount: { $sum: 1 }
        }
      }
    ]);

    const totalOutstandingSum = summaryAgg[0]?.totalOutstandingSum || 0;
    const customersWithDuesCount = summaryAgg[0]?.customersWithDuesCount || 0;
    const settledAccountsCount = summaryAgg[0]?.settledAccountsCount || 0;
    const totalCustomersCount = summaryAgg[0]?.totalCustomersCount || 0;

    // Get total count for paginating the filtered table
    const total = await User.countDocuments(query);
    const totalPages = Math.ceil(total / itemsPerPage) || 1;

    res.status(200).json({
      success: true,
      data: formattedUsers,
      summary: {
        totalOutstandingSum: Math.round(totalOutstandingSum),
        customersWithDuesCount,
        settledAccountsCount,
        totalCustomers: totalCustomersCount || total
      },
      pagination: {
        total,
        currentPage,
        itemsPerPage,
        totalPages,
        hasNextPage: currentPage < totalPages,
        hasPreviousPage: currentPage > 1
      }
    });
  } catch (error) {
    console.error("Error in getAllUsersFromPayments:", error);
    res.status(500).json({
      success: false,
      message: "Internal server error",
      error: error.message
    });
  }
};

// Get all payments for a specific user
const getUserPayments = async (req, res) => {
  try {
    const { userId } = req.params;
    const { page = 1, limit = 10, taxType, startDate, endDate, detailsType } = req.query;
    const currentPage = Number(page);
    const itemsPerPage = Number(limit);
    const skip = (currentPage - 1) * itemsPerPage;

    if (!userId) {
      return res.status(400).json({
        message: "userId is required",
        success: false,
      });
    }

    if (!mongoose.Types.ObjectId.isValid(userId)) {
      return res.status(400).json({
        message: "Invalid userId",
        success: false,
      });
    }

    // Check if user exists
    const user = await User.findById(userId);
    if (!user) {
      return res.status(404).json({
        message: "User not found",
        success: false,
      });
    }
    if (!taxType || (taxType !== "withTax" && taxType !== "withoutTax")) {
      return res.status(400).json({
        message: "Invalid or missing taxType. Must be 'withTax' or 'withoutTax'.",
        success: false,
      });
    }
    // Validate detailsType (default to "withoutDetails" if not passed)
    const effectiveDetailsType = detailsType || "withoutDetails";
    if (effectiveDetailsType !== "withDetails" && effectiveDetailsType !== "withoutDetails") {
      return res.status(400).json({
        message: "Invalid detailsType. Must be 'withDetails' or 'withoutDetails'.",
        success: false,
      });
    }

    // Build date filter
    let dateFilter = {};
    if (startDate || endDate) {
      dateFilter.date = {};
      if (startDate) {
        dateFilter.date.$gte = new Date(startDate);
      }
      if (endDate) {
        const endDateTime = new Date(endDate);
        endDateTime.setHours(23, 59, 59, 999);
        dateFilter.date.$lte = endDateTime;
      }
    }

    // Validate date filter
    if (startDate && endDate && new Date(startDate) > new Date(endDate)) {
      return res.status(400).json({
        message: "Invalid date range",
        success: false,
      });
    }

    const getEffectiveTime = (p) => {
      const d = new Date(p.date || p.createdAt);
      const c = new Date(p.createdAt || p.date);
      
      const hasExplicitTime = d.getUTCHours() !== 0 || d.getUTCMinutes() !== 0 || d.getUTCSeconds() !== 0 || d.getUTCMilliseconds() !== 0;
      
      if (hasExplicitTime) {
        return d.getTime();
      }
      
      const year = d.getUTCFullYear();
      const month = d.getUTCMonth();
      const day = d.getUTCDate();
      const hours = c.getUTCHours();
      const minutes = c.getUTCMinutes();
      const seconds = c.getUTCSeconds();
      const ms = c.getUTCMilliseconds();
      
      return new Date(Date.UTC(year, month, day, hours, minutes, seconds, ms)).getTime();
    };

    // 1. Gather all phone variations for this user
    const phones = new Set();
    [user.phone, user.alternateNumber].forEach(p => {
      if (p) {
        const clean = p.toString().replace(/\D/g, "").slice(-10);
        if (clean) { phones.add(clean); phones.add(p.toString().trim()); }
      }
    });

    // 2. Gather user orders to find orderIds and delivery phone numbers
    const orderConditions = [
      { userId: user._id },
      { customerId: user._id },
    ];
    if (user.userId && mongoose.Types.ObjectId.isValid(user.userId)) {
      orderConditions.push({ userId: user.userId });
      orderConditions.push({ customerId: user.userId });
    }
    if (user.userId) {
      orderConditions.push({ "deliveryDetails.name": user.userId });
    }
    if (user.fullName) {
      orderConditions.push({ "deliveryDetails.name": user.fullName });
    }

    const userOrders = await Order.find({
      $or: orderConditions
    }).select("orderId deliveryDetails paidAmount totalAmount pendingAmount taxType paymentMode orderRemark date createdAt products status").lean();

    const orderIds = userOrders.map(o => o.orderId).filter(Boolean);
    userOrders.forEach(o => {
      if (o?.deliveryDetails?.phone) {
        const clean = o.deliveryDetails.phone.toString().replace(/\D/g, "").slice(-10);
        if (clean) phones.add(clean);
      }
    });

    // 3. Gather user sales orders to discover phones and pending sales orders
    const salesOrderConditions = [
      { userId: user._id },
    ];
    if (user.userId && mongoose.Types.ObjectId.isValid(user.userId)) {
      salesOrderConditions.push({ userId: user.userId });
    }
    if (user.userId) {
      salesOrderConditions.push({ "deliveryDetails.name": user.userId });
    }
    if (user.fullName) {
      salesOrderConditions.push({ "deliveryDetails.name": user.fullName });
    }

    const userSalesOrders = await SalesOrder.find({
      $or: salesOrderConditions
    }).populate("salesExecutiveId", "name fullName").lean();

    userSalesOrders.forEach(s => {
      if (s?.deliveryDetails?.phone) {
        const clean = s.deliveryDetails.phone.toString().replace(/\D/g, "").slice(-10);
        if (clean) phones.add(clean);
      }
    });

    // 4. Query payments collection with comprehensive OR conditions
    const orConditions = [
      { customerId: user._id },
      { userId: user.userId },
    ];
    if (user.userId && mongoose.Types.ObjectId.isValid(user.userId)) {
      orConditions.push({ customerId: user.userId });
    }
    if (phones.size > 0) {
      orConditions.push({ phoneNumber: { $in: Array.from(phones) } });
    }
    if (orderIds.length > 0) {
      orConditions.push({ orderId: { $in: orderIds } });
    }
    const escapeRegexPattern = (s) => s.replace(/[-[\]{}()*+?.,\\^$|#\s]/g, "\\$&");
    if (user.fullName && user.fullName.trim()) {
      orConditions.push({ customerName: new RegExp("^" + escapeRegexPattern(user.fullName.trim()) + "$", "i") });
    }
    if (user.userId && user.userId.trim()) {
      orConditions.push({ customerName: new RegExp("^" + escapeRegexPattern(user.userId.trim()) + "$", "i") });
    }

    const existingPayments = await Payment.find({
      taxType,
      $or: orConditions
    }).lean();

    // 5. Synthesize pending Sales Orders and Orders not yet in payments collection
    const existingOrderIds = new Set(existingPayments.map(p => p.orderId).filter(Boolean));
    const syntheticEntries = [];

    userSalesOrders.forEach(so => {
      const isMatchingTax = !so.taxType || so.taxType === taxType;
      if (isMatchingTax && (!so.orderId || !existingOrderIds.has(so.orderId))) {
        syntheticEntries.push({
          _id: so._id,
          orderId: so.orderId,
          customerName: user.fullName || user.userId || so?.deliveryDetails?.name || "Customer",
          phoneNumber: so?.deliveryDetails?.phone || user.phone || "",
          paymentAmount: so.paidAmount || 0,
          ordersPendingAmount: so.totalAmount || so.pendingAmount || 0,
          taxType,
          paymentMode: so.paymentMode || "Credit",
          remark: so.orderRemark || "Sales Order (Pending Approval)",
          date: so.date || so.createdAt,
          createdAt: so.createdAt || so.date,
          status: so.status === "Approved" ? "Approved" : "Pending",
          createdBy: "salesExecutive",
          salesExecutiveName: so.salesExecutiveId?.fullName || so.salesExecutiveId?.name || "Sales Executive",
          salesExecutiveId: so.salesExecutiveId?._id || so.salesExecutiveId || null,
          products: {
            products: (so.products || []).map(p => ({
              productId: p.productId || p._id,
              name: p.name,
              quantity: p.quantity || 1,
              amount: p.amount || p.price || 0,
              remark: p.remark || ""
            }))
          },
          isSalesOrder: true
        });
        if (so.orderId) existingOrderIds.add(so.orderId);
      }
    });

    userOrders.forEach(ord => {
      const isMatchingTax = !ord.taxType || ord.taxType === taxType;
      if (isMatchingTax && (!ord.orderId || !existingOrderIds.has(ord.orderId))) {
        syntheticEntries.push({
          _id: ord._id,
          orderId: ord.orderId,
          customerName: user.fullName || user.userId || ord?.deliveryDetails?.name || "Customer",
          phoneNumber: ord?.deliveryDetails?.phone || user.phone || "",
          paymentAmount: ord.paidAmount || 0,
          ordersPendingAmount: ord.totalAmount || ord.pendingAmount || 0,
          taxType,
          paymentMode: ord.paymentMode || "Credit",
          remark: ord.orderRemark || "Order",
          date: ord.date || ord.createdAt,
          createdAt: ord.createdAt || ord.date,
          status: ord.status === "cancelled" ? "Rejected" : "Approved",
          createdBy: "admin",
          products: {
            products: (ord.products || []).map(p => ({
              productId: p.productId || p._id,
              name: p.name,
              quantity: p.quantity || 1,
              amount: p.amount || 0,
              remark: p.remark || ""
            }))
          }
        });
        if (ord.orderId) existingOrderIds.add(ord.orderId);
      }
    });

    // Determine the pending amount on the user profile for the given taxType
    const profilePendingAmount = Number(
      (taxType === "withTax"
        ? user.totalWithTaxOrdersPendingAmount
        : user.totalWithoutTaxOrdersPendingAmount) || 0
    );

    // If customer has recorded outstanding balance on profile but no order/payment entries exist
    if (existingPayments.length === 0 && syntheticEntries.length === 0 && profilePendingAmount > 0) {
      syntheticEntries.push({
        _id: new mongoose.Types.ObjectId(),
        orderId: "OPENING-BAL",
        customerName: user.fullName || user.userId || "Customer",
        phoneNumber: user.phone || "",
        paymentAmount: 0,
        ordersPendingAmount: profilePendingAmount,
        taxType,
        paymentMode: "Balance Forward",
        remark: "Opening Balance / Previous Outstanding",
        date: user.createdAt || new Date(),
        createdAt: user.createdAt || new Date(),
        status: "Approved",
        createdBy: "admin",
        products: {
          products: []
        },
        isOpeningBalance: true
      });
    }

    const allPayments = [...existingPayments, ...syntheticEntries];

    allPayments.sort((a, b) => {
      const diff = getEffectiveTime(a) - getEffectiveTime(b);
      if (diff !== 0) return diff;
      return a._id.toString().localeCompare(b._id.toString());
    });

    // Calculate running balance for all payments
    // Rules:
    // 1. Rejected payments are excluded from calculations (line-cut in UI).
    // 2. Pending payments (under review) do NOT deduct from running balance until Approved.
    let runningBalance = 0;
    const paymentsWithBalance = allPayments.map(payment => {
      const isApprovedOrLegacy = !payment.status || payment.status === "Approved";
      if (payment.status !== "Rejected") {
        if (payment.ordersPendingAmount !== undefined && payment.ordersPendingAmount !== null) {
          runningBalance += payment.ordersPendingAmount;
        }
        if (isApprovedOrLegacy && payment.paymentAmount !== undefined && payment.paymentAmount !== null) {
          runningBalance -= payment.paymentAmount;
        }
      }
      return {
        ...payment,
        calculatedBalance: runningBalance < 0 ? 0 : runningBalance
      };
    });

    // Apply date filter in memory
    let filteredPayments = paymentsWithBalance;
    if (startDate || endDate) {
      filteredPayments = paymentsWithBalance.filter(payment => {
        const paymentDate = new Date(payment.date);
        if (startDate && paymentDate < new Date(startDate)) return false;
        if (endDate) {
          const endDateTime = new Date(endDate);
          endDateTime.setHours(23, 59, 59, 999);
          if (paymentDate > endDateTime) return false;
        }
        return true;
      });
    }

    // Get total count after filtering
    const totalPayments = filteredPayments.length;

    // Apply pagination properly (no artificial slice(-15) which broke exports and pagination)
    const payments = filteredPayments.slice(skip, skip + itemsPerPage);
    
    // For the first page, start balance is 0, otherwise get the last balance from previous page
    let balanceAfterPayment = 0;
    if (skip > 0 && payments.length > 0) {
      const firstPayment = payments[0];
      const firstPaymentIndex = paymentsWithBalance.findIndex(
        p => p._id.toString() === firstPayment._id.toString()
      );
      
      if (firstPaymentIndex > 0) {
        balanceAfterPayment = paymentsWithBalance[firstPaymentIndex - 1].calculatedBalance;
      }
    }
    
    let formattedPayments;
    if (effectiveDetailsType === "withoutDetails") {
      // Use the pre-calculated balance from the complete dataset
      formattedPayments = payments.map(payment => {
        balanceAfterPayment = payment.calculatedBalance;
        const orderAmount = Number(payment.ordersPendingAmount || 0);
        const paidAmount = Number(payment.paymentAmount || 0);
        const isOrderOnly = (orderAmount > 0 || Boolean(payment.orderId)) && paidAmount === 0;
        const resolvedMode = payment.isOpeningBalance || payment.orderId === "OPENING-BAL"
          ? "Opening Balance"
          : isOrderOnly
          ? (Boolean(payment.deliveryMemo) || taxType === "withoutTax" ? "Delivery Memo" : "Tax Invoice")
          : (payment.paymentMode || "Cash");

        const result = {
          paymentId: payment._id,
          orderId: payment.orderId || null,
          isSalesOrder: Boolean(payment.isSalesOrder),
          isOpeningBalance: Boolean(payment.isOpeningBalance),
          transactionId: payment.transactionId || null,
          customerName: payment.customerName,
          date: new Date(getEffectiveTime(payment)),
          remark: payment.remark || "",
          paymentAmount: payment.paymentAmount || 0,
          balanceAfterPayment: balanceAfterPayment < 0 ? 0 : balanceAfterPayment,
          status: payment.status || "Approved",
          ...buildPaymentSlipMeta(payment),
          createdBy: payment.createdBy || "admin",
          salesExecutiveId: payment.salesExecutiveId || null,
          salesExecutiveName: payment.salesExecutiveName || "",
          executiveLocation: payment.executiveLocation || null,
          paymentMode: resolvedMode,
          deliveryMemo: Boolean(payment.deliveryMemo),
          chequeReferenceNumber: payment.chequeReferenceNumber || "",
          chequeDate: payment.chequeDate || null,
          chequeImage: payment.chequeImage || null,
          transactionReferenceNumber: payment.transactionReferenceNumber || "",
          upiScreenImage: payment.upiScreenImage || null,
          cashVoucherImage: payment.cashVoucherImage || null,
          proofImage: payment.cashVoucherImage || payment.chequeImage || payment.upiScreenImage || null,
          approvedDate: payment.approvedDate || null,
          rejectedDate: payment.rejectedDate || null,
          rejectionReason: payment.rejectionReason || "",
        };
        if (payment.ordersPendingAmount !== undefined && payment.ordersPendingAmount !== null) {
          result.newOrderPendingAmount = payment.ordersPendingAmount;
        }
        return result;
      });
    } else if (effectiveDetailsType === "withDetails") {
      // Format payments with details of products
      formattedPayments = [];
      for (const payment of payments) {
        balanceAfterPayment = payment.calculatedBalance;
        
        let productList = [];
        if (Array.isArray(payment.products)) {
          productList = payment.products;
        } else if (Array.isArray(payment.products?.products)) {
          productList = payment.products.products;
        } else if (Array.isArray(payment.products?.items)) {
          productList = payment.products.items;
        } else if (Array.isArray(payment.items)) {
          productList = payment.items;
        } else if (Array.isArray(payment.order?.products)) {
          productList = payment.order.products;
        } else if (payment.orderId) {
          const ord = await Order.findOne({
            $or: [
              { orderId: payment.orderId },
              ...(mongoose.Types.ObjectId.isValid(payment.orderId) ? [{ _id: payment.orderId }] : [])
            ]
          }).select("products").lean();
          if (ord && Array.isArray(ord.products) && ord.products.length > 0) {
            productList = ord.products;
          } else {
            const so = await SalesOrder.findOne({
              $or: [
                { orderId: payment.orderId },
                ...(mongoose.Types.ObjectId.isValid(payment.orderId) ? [{ _id: payment.orderId }] : [])
              ]
            }).select("products").lean();
            if (so && Array.isArray(so.products)) {
              productList = so.products;
            }
          }
        }

        const normalizedProducts = {
          products: productList.map(p => ({
            productId: p._id || p.productId,
            name: p.name || p.productName || "Item",
            quantity: p.quantity != null ? p.quantity : 1,
            amount: p.amount != null ? p.amount : (p.price != null ? p.price : 0),
            remark: p.remark || ""
          }))
        };

        const orderAmount = Number(payment.ordersPendingAmount || 0);
        const paidAmount = Number(payment.paymentAmount || 0);
        const isOrderOnly = (orderAmount > 0 || Boolean(payment.orderId)) && paidAmount === 0;
        const resolvedMode = payment.isOpeningBalance || payment.orderId === "OPENING-BAL"
          ? "Opening Balance"
          : isOrderOnly
          ? (Boolean(payment.deliveryMemo) || taxType === "withoutTax" ? "Delivery Memo" : "Tax Invoice")
          : (payment.paymentMode || "Cash");

        const result = {
          paymentId: payment._id,
          orderId: payment.orderId || null,
          isSalesOrder: Boolean(payment.isSalesOrder),
          isOpeningBalance: Boolean(payment.isOpeningBalance),
          transactionId: payment.transactionId || null,
          customerName: payment.customerName,
          date: new Date(getEffectiveTime(payment)),
          remark: payment.remark || "",
          paymentAmount: payment.paymentAmount || 0,
          balanceAfterPayment: balanceAfterPayment < 0 ? 0 : balanceAfterPayment,
          products: normalizedProducts,
          status: payment.status || "Approved",
          ...buildPaymentSlipMeta(payment),
          createdBy: payment.createdBy || "admin",
          salesExecutiveId: payment.salesExecutiveId || null,
          salesExecutiveName: payment.salesExecutiveName || "",
          executiveLocation: payment.executiveLocation || null,
          paymentMode: resolvedMode,
          deliveryMemo: Boolean(payment.deliveryMemo),
          chequeReferenceNumber: payment.chequeReferenceNumber || "",
          chequeDate: payment.chequeDate || null,
          chequeImage: payment.chequeImage || null,
          transactionReferenceNumber: payment.transactionReferenceNumber || "",
          upiScreenImage: payment.upiScreenImage || null,
          cashVoucherImage: payment.cashVoucherImage || null,
          proofImage: payment.cashVoucherImage || payment.chequeImage || payment.upiScreenImage || null,
          approvedDate: payment.approvedDate || null,
          rejectedDate: payment.rejectedDate || null,
          rejectionReason: payment.rejectionReason || "",
        };
        if (payment.ordersPendingAmount !== undefined && payment.ordersPendingAmount !== null) {
          result.newOrderPendingAmount = payment.ordersPendingAmount;
        }
        formattedPayments.push(result);
      }
    }

    // Calculate total pending amount
    let totalPendingAmount = 0;
    if (taxType === "withTax") {
      totalPendingAmount = user.totalWithTaxOrdersPendingAmount || 0;
    }
    else if (taxType === "withoutTax") {
      totalPendingAmount = user.totalWithoutTaxOrdersPendingAmount || 0;
    }

    // Calculate total payment under review (pending approvals)
    const totalPendingUnderReview = allPayments
      .filter(p => p.status === "Pending")
      .reduce((sum, p) => sum + (Number(p.paymentAmount) || 0), 0);

    res.status(200).json({
      message: "User payments retrieved successfully",
      data: {
        userName: user.fullName || user.username || user.userId || "Customer",
        payments: formattedPayments,
        totalPendingAmount,
        totalPendingUnderReview: Number(totalPendingUnderReview.toFixed(2)),
        totalPayments,
        dateRange: {
          startDate: startDate || null,
          endDate: endDate || null
        },
        pagination: {
          total: totalPayments,
          currentPage,
          itemsPerPage,
          totalPages: Math.ceil(totalPayments / itemsPerPage),
          hasNextPage: currentPage < Math.ceil(totalPayments / itemsPerPage),
          hasPreviousPage: currentPage > 1
        }
      },
      success: true,
    });
  } catch (error) {
    console.error("Error fetching user payments:", error);
    res.status(500).json({
      message: "Internal server error",
      error: error.message,
      success: false,
    });
  }
};


// get all payments of all users
const getAllUsersPayments = async (req, res) => {
  try {
    const { page = 1, limit = 10, taxType, startDate, endDate, customerName } = req.query;
    const currentPage = Number(page);
    const itemsPerPage = Number(limit);
    const skip = (currentPage - 1) * itemsPerPage;

    if (!taxType || (taxType !== "withTax" && taxType !== "withoutTax")) {
      return res.status(400).json({
        message: "Invalid or missing taxType. Must be 'withTax' or 'withoutTax'.",
        success: false,
      });
    }

    // Build date filter
    let dateFilter = {};
    if (startDate || endDate) {
      dateFilter.date = {};
      if (startDate) {
        dateFilter.date.$gte = new Date(startDate);
      }
      if (endDate) {
        const endDateTime = new Date(endDate);
        endDateTime.setHours(23, 59, 59, 999);
        dateFilter.date.$lte = endDateTime;
      }
    }

    // Validate date filter
    if (startDate && endDate && new Date(startDate) > new Date(endDate)) {
      return res.status(400).json({
        message: "Invalid date range",
        success: false,
      });
    }

    if (customerName) {
      dateFilter.customerName = { $regex: customerName, $options: 'i' };
    }

    // Get total count of payments
    const totalPayments = await Payment.countDocuments({
      taxType,
      ...dateFilter
    });

    // all users from User collection
    let users;
    if (customerName) {
      users = await User.find({ fullName: { $regex: customerName, $options: 'i' } });
    } else {
      users = await User.find();
    }
    // Calculate total pending amount of all users based on taxType
    let totalPendingAmount = 0;
    if (taxType === "withTax") {
      totalPendingAmount = users.reduce((sum, user) => sum + (user.totalWithTaxOrdersPendingAmount || 0), 0);
    }
    else if (taxType === "withoutTax") {
      totalPendingAmount = users.reduce((sum, user) => sum + (user.totalWithoutTaxOrdersPendingAmount || 0), 0);
    }
    if (totalPendingAmount === 0) {
      totalPendingAmount = 0;
    }

    // Sort by date and _id for stable ordering
    const sortOrder = { date: 1, _id: 1 };

    // Get paginated payments for the user
    const payments = await Payment.find({
      taxType,
      ...dateFilter,
      ...(customerName ? { customerName: { $regex: customerName, $options: 'i' } } : {})
    })
      .sort(sortOrder)
      .skip(skip)
      .limit(itemsPerPage);

    // Calculate balanceAfterPayment up to the start of the current page
    let balanceAfterPayment = 0;
    if (skip > 0 && payments.length > 0) {
      const firstPayment = payments[0];
      // Get all payments before the first payment on this page
      const previousPayments = await Payment.find({
        taxType,
        ...dateFilter,
        ...(customerName ? { customerName: { $regex: customerName, $options: 'i' } } : {}),
        $or: [
          { date: { $lt: firstPayment.date } },
          { date: firstPayment.date, _id: { $lt: firstPayment._id } }
        ]
      }).sort(sortOrder);

      previousPayments.forEach(payment => {
        if (payment.ordersPendingAmount !== undefined && payment.ordersPendingAmount !== null) {
          balanceAfterPayment += payment.ordersPendingAmount;
        }
        if (payment.paymentAmount !== undefined && payment.paymentAmount !== null) {
          balanceAfterPayment -= payment.paymentAmount;
        }
      });
    }

    // Now, as before, use balanceAfterPayment as the starting value for the current page
    const formattedPayments = payments.map(payment => {
      if (payment.ordersPendingAmount !== undefined && payment.ordersPendingAmount !== null) {
        balanceAfterPayment += payment.ordersPendingAmount;
      }
      if (payment.paymentAmount !== undefined && payment.paymentAmount !== null) {
        balanceAfterPayment -= payment.paymentAmount;
      }
      const result = {
        paymentId: payment._id,
        customerName: payment.customerName,
        date: payment.date,
        remark: payment.remark || "",
        paymentAmount: payment.paymentAmount || 0,
        balanceAfterPayment: balanceAfterPayment < 0 ? 0 : balanceAfterPayment,
        createdBy: payment.createdBy || "admin",
        salesExecutiveId: payment.salesExecutiveId || null,
        salesExecutiveName: payment.salesExecutiveName || "",
        executiveLocation: payment.executiveLocation || null,
      };
      if (payment.ordersPendingAmount !== undefined && payment.ordersPendingAmount !== null) {
        result.newOrderPendingAmount = payment.ordersPendingAmount;
      }
      return result;
    });

    // If totalPendingAmount is 0, set balanceAfterPayment to 0 for all payments
    // if (totalPendingAmount === 0) {
    //   formattedPayments.forEach(payment => {
    //     payment.balanceAfterPayment = 0;
    //   });
    // }

    //get all payments without skip and limit
    let allPaymentsWithoutSkipLimit;
    if (customerName) {
      allPaymentsWithoutSkipLimit = await Payment.find({
        taxType,
        ...dateFilter,
        customerName: { $regex: customerName, $options: 'i' }
      });
    } else {
      allPaymentsWithoutSkipLimit = await Payment.find({
        taxType,
        ...dateFilter
      });
    }
    // get total orders amount of all users from payments
    const totalOrdersAmount = allPaymentsWithoutSkipLimit.reduce((sum, payment) => sum + (payment.ordersPendingAmount || 0), 0);
    // get total payments amount of all users from payments
    const totalPaymentsAmount = allPaymentsWithoutSkipLimit.reduce((sum, payment) => sum + (payment.paymentAmount || 0), 0);
    // get total payments count
    const totalPaymentsCount = allPaymentsWithoutSkipLimit.length;

    res.status(200).json({
      message: "All payments retrieved successfully",
      data: {
        payments: formattedPayments,
        totalPendingAmount,
        totalOrdersAmount,
        totalPaymentsAmount,
        totalPayments: totalPaymentsCount,
        dateRange: {
          startDate: startDate || null,
          endDate: endDate || null
        },
        pagination: {
          total: totalPaymentsCount,
          currentPage,
          itemsPerPage,
          totalPages: Math.ceil(totalPaymentsCount / itemsPerPage),
          hasNextPage: currentPage < Math.ceil(totalPaymentsCount / itemsPerPage),
          hasPreviousPage: currentPage > 1
        }
      },
      success: true,
    });
  } catch (error) {
    console.error("Error fetching payments:", error);
    res.status(500).json({
      message: "Internal server error",
      error: error.message,
      success: false,
    });
  }
};

// Approve Customer Payment (Admin action)
const approveCustomerPayment = async (req, res) => {
  try {
    const { paymentId } = req.params;

    if (!paymentId || !mongoose.Types.ObjectId.isValid(paymentId)) {
      return res.status(400).json({
        message: "Invalid or missing paymentId",
        success: false,
      });
    }

    const payment = await Payment.findById(paymentId);
    if (!payment) {
      return res.status(404).json({
        message: "Payment record not found",
        success: false,
      });
    }

    if (payment.status === "Approved") {
      return res.status(400).json({
        message: "Payment is already approved",
        success: false,
      });
    }

    if (payment.status === "Rejected") {
      return res.status(400).json({
        message: "Rejected payment cannot be approved. This action is irreversible.",
        success: false,
      });
    }

    // Find the user by phone number
    const user = await User.findOne({ phone: payment.phoneNumber });
    if (!user) {
      return res.status(404).json({
        message: "Customer account not found for this payment",
        success: false,
      });
    }

    // Deduct paymentAmount from customer's pending amount
    const amountToDeduct = Number(payment.paymentAmount || 0);
    if (payment.taxType === "withoutTax") {
      user.totalWithoutTaxOrdersPendingAmount = Math.max(
        0,
        Number(((user.totalWithoutTaxOrdersPendingAmount || 0) - amountToDeduct).toFixed(2))
      );
    } else {
      user.totalWithTaxOrdersPendingAmount = Math.max(
        0,
        Number(((user.totalWithTaxOrdersPendingAmount || 0) - amountToDeduct).toFixed(2))
      );
    }
    await user.save();

    // Update payment status
    payment.status = "Approved";
    payment.approvedDate = new Date();
    payment.statusActionBy = {
      adminId: req.user?._id || req.admin?._id || null,
      adminName: req.user?.fullName || req.admin?.name || "Admin",
    };
    await payment.save();
    await maybeAutoGeneratePaymentSlipPdf(payment._id);
    const updatedPayment = (await Payment.findById(payment._id)) || payment;

    return res.status(200).json({
      success: true,
      message: `Payment #${payment.transactionId || payment._id} approved successfully!`,
      data: {
        payment: updatedPayment,
        remainingWithTaxPendingAmount: user.totalWithTaxOrdersPendingAmount,
        remainingWithoutTaxPendingAmount: user.totalWithoutTaxOrdersPendingAmount,
      },
    });
  } catch (error) {
    console.error("Error approving customer payment:", error);
    return res.status(500).json({
      message: "Internal server error while approving payment",
      error: error.message,
      success: false,
    });
  }
};

// Reject Customer Payment (Admin action)
const rejectCustomerPayment = async (req, res) => {
  try {
    const { paymentId } = req.params;
    const { rejectionReason = "" } = req.body || {};

    if (!paymentId || !mongoose.Types.ObjectId.isValid(paymentId)) {
      return res.status(400).json({
        message: "Invalid or missing paymentId",
        success: false,
      });
    }

    const payment = await Payment.findById(paymentId);
    if (!payment) {
      return res.status(404).json({
        message: "Payment record not found",
        success: false,
      });
    }

    if (payment.status === "Approved") {
      return res.status(400).json({
        message: "Approved payment cannot be rejected. This action is irreversible.",
        success: false,
      });
    }

    if (payment.status === "Rejected") {
      return res.status(400).json({
        message: "Payment is already rejected",
        success: false,
      });
    }

    // Update payment status to Rejected (Customer balance is untouched)
    payment.status = "Rejected";
    payment.rejectedDate = new Date();
    payment.rejectionReason = rejectionReason ? rejectionReason.toString().trim() : "Rejected by administrator";
    payment.statusActionBy = {
      adminId: req.user?._id || req.admin?._id || null,
      adminName: req.user?.fullName || req.admin?.name || "Admin",
    };
    await payment.save();

    return res.status(200).json({
      success: true,
      message: `Payment #${payment.transactionId || payment._id} has been rejected. It will be excluded from ledger calculations.`,
      data: {
        payment,
      },
    });
  } catch (error) {
    console.error("Error rejecting customer payment:", error);
    return res.status(500).json({
      message: "Internal server error while rejecting payment",
      error: error.message,
      success: false,
    });
  }
};

module.exports = {
  createOrder,
  orderHistory,
  getAllPendingPayments,
  confirmOrder,
  addOrder,
  editOrder,
  getAllOrders,
  getAllDummyOrders,
  deleteDummyOrder,
  getDummyOrderById,
  orderSummary,
  viewOrderSummaryDetails,
  invoice,
  downloadInvoicePdf,
  generateOrderInvoiceManual,
  downloadSampleInvoicePdf,
  generateCustomInvoicePdf,
  downloadOrViewPaymentSlipPdf,
  getPaymentSlipDetails,
  updateAndGeneratePaymentSlip,
  generatePaymentSlipManual,
  downloadSamplePaymentSlipPdf,
  generateCustomPaymentSlipPdf,
  checkInvoiceNumber,
  updateInvoiceDetails,
  createCustomInvoice,
  paymentSlip,
  paymentHistory,
  paymentSummary,
  downloadCustomerStatementPdf,
  getProductFromOrderHistory,
  userOrderSummary,
  getOrderById,
  deleteOrder,
  getAllPaymentSlips,
  getAllOrdersOverview,
  getUserOrderIds,

  addOrderPayment,
  addOrderWithTaxPayment,
  addOrderWithoutTaxPayment,
  approveCustomerPayment,
  rejectCustomerPayment,
  // updateOrderPayment,
  deleteOrderPayment,
  getParticularPayment,
  getAllPayments,

  getPaymentModes,
  getAllUsersFromPayments,
  getUserPayments,
  getAllUsersPayments,
  // getAllSuppliersFromPayments,
};