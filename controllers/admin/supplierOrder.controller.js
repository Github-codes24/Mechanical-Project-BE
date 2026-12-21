const { default: mongoose } = require('mongoose');
const Supplier = require('../../models/supplierModel');
const SupplierOrder = require('../../models/supplierOrderModel');
const SupplierPayment = require('../../models/supplierPaymentModel');
const generateSupplierOrderId = require('../../utils/generateSupplierOrderId');
const Product = require('../../models/productModel');
const InventoryAdjustmentLog = require('../../models/inventoryAdjustmentLogModel');
const { getFYFromDate, isFYLocked } = require('../../utils/financialYearHelper');

// Create a new order
const createOrder = async (req, res) => {
    try {
        const { invoiceNumber, date, supplierId, supplierName, supplierMobile, supplierEmail, supplierAddress, gstNumber, products, totalAmount, amountPaid, outstandingAmount, orderRemark } = req.body;
        if (!supplierId || !supplierName) {
            return res.status(400).json({ message: 'Supplier ID and Name are required', success: false });
        }

        const orderFY = getFYFromDate(date || new Date());
        if (await isFYLocked(orderFY.yearCode)) {
            return res.status(403).json({ message: `${orderFY.displayName} is locked for audit. Cannot create orders.`, success: false });
        }
        if (!mongoose.Types.ObjectId.isValid(supplierId)) {
            return res.status(400).json({ message: 'Invalid Supplier ID', success: false });
        }
        // Generate orderId automatically
        const orderId = await generateSupplierOrderId();
        if (!orderId) {
            return res.status(500).json({ message: 'Error generating order ID', success: false });
        }
        const supplier = await Supplier.findById(supplierId);
        if (!supplier) {
            return res.status(404).json({ message: 'Supplier not found', success: false });
        }
        if (supplierMobile) {
            const nobileRegex = /^[0-9]{10}$/;
            if (!nobileRegex.test(supplierMobile)) {
                return res.status(400).json({ message: 'Invalid mobile number format', success: false });
            }
        }
        if (supplierEmail) {
            const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
            if (!emailRegex.test(supplierEmail)) {
                return res.status(400).json({ message: 'Invalid email format', success: false });
            }
        }

        // Calculate total amount and validate products
        let calculatedTotalAmount = 0;
        const validatedProducts = [];

        let taxTypeForPayment;
        if (products && products.length > 0) {
            for (const product of products) {
                const { productName, quantity, price, amount, remark, productsTotalAmount, withoutTax, totalAmountWithTax, totalAmountWithOutTax, taxPercentage, productId } = product;

                if (!productName || !quantity || !amount ||!productsTotalAmount  || withoutTax === undefined || !totalAmountWithTax || !totalAmountWithOutTax) {
                    return res.status(400).json({ message: 'Product name, quantity, productsTotalAmount, withoutTax, totalAmountWithTax, totalAmountWithOutTax, and amount are required', success: false });
                }
                if (quantity <= 0) {
                    return res.status(400).json({ message: 'Quantity must be greater than zero', success: false });
                }
                if (amount < 0) {
                    return res.status(400).json({ message: 'Amount cannot be negative', success: false });
                }
                if (withoutTax === true) {
                  taxTypeForPayment = "withoutTax";
                } else {
                  taxTypeForPayment = "withTax";
                }

                // Calculate product total based on withoutTax flag
                const productTotal = amount * quantity;
                calculatedTotalAmount += productTotal;

                // Add product to validated list with withoutTax flag
                validatedProducts.push({
                    ...product,
                    withoutTax: withoutTax || false,
                    taxPercentage: taxPercentage || 0
                });
            }
        }

        // Validate total amount
        if (totalAmount) {
            if (totalAmount < 0) {
                return res.status(400).json({ message: 'Total amount cannot be negative', success: false });
            }
        }

        let paymentInstallments = [];

        if (amountPaid) {
            if (amountPaid < 0) {
                return res.status(400).json({ message: 'Paid amount cannot be negative', success: false });
            }
            if (amountPaid > totalAmount) {
                return res.status(400).json({ message: 'Paid amount cannot exceed total amount', success: false });
            }
            paymentInstallments.push({
                amount: amountPaid,
                date: new Date()
            });
        }

        if (outstandingAmount) {
            if (outstandingAmount < 0) {
                return res.status(400).json({ message: 'Outstanding amount cannot be negative', success: false });
            }
        }

        const order = new SupplierOrder({
            orderId,
            invoiceNumber,
            date: date ? new Date(date) : new Date(),
            supplierId,
            supplierName,
            supplierMobile,
            supplierEmail,
            supplierAddress,
            gstNumber,
            products: validatedProducts,
            totalAmount,
            amountPaid,
            paymentInstallments,
            outstandingAmount,
            orderRemark
        });

        await order.save();

        // Sync inventory delta when products are added, removed, or quantity changed
        if (products && Array.isArray(products)) {
            const toKey = (p) => {
                const pid = p.productId ? String(p.productId) : "";
                if (pid && mongoose.Types.ObjectId.isValid(pid)) return `id:${pid}`;
                return `name:${(p.productName || "").trim().toLowerCase()}`;
            };

            const oldMap = new Map();
            for (const p of oldProductsSnapshot) {
                const k = toKey(p);
                const prev = oldMap.get(k) || { productId: p.productId, productName: p.productName, qty: 0 };
                prev.qty += Number(p.quantity) || 0;
                oldMap.set(k, prev);
            }

            const newMap = new Map();
            for (const p of order.products || []) {
                const k = toKey(p);
                const prev = newMap.get(k) || { productId: p.productId ? String(p.productId) : "", productName: (p.productName || "").trim(), qty: 0 };
                prev.qty += Number(p.quantity) || 0;
                newMap.set(k, prev);
            }

            const allKeys = new Set([...oldMap.keys(), ...newMap.keys()]);
            for (const k of allKeys) {
                try {
                    const oldEntry = oldMap.get(k);
                    const newEntry = newMap.get(k);
                    const delta = (newEntry?.qty || 0) - (oldEntry?.qty || 0);
                    if (delta === 0) continue;

                    const prodId = newEntry?.productId || oldEntry?.productId;
                    const prodName = newEntry?.productName || oldEntry?.productName || "";
                    let customerProduct = null;

                    if (prodId && mongoose.Types.ObjectId.isValid(prodId)) {
                        customerProduct = await Product.findOne({ supplierProductId: prodId });
                    }
                    if (!customerProduct && prodName) {
                        const escapedName = prodName.replace(/[-/\\^$*+?.()|[\]{}]/g, "\\$&");
                        customerProduct = await Product.findOne({
                            name: { $regex: new RegExp(`^${escapedName}$`, "i") },
                        });
                    }

                    if (customerProduct) {
                        const prevStock = Number(customerProduct.stock || 0);
                        const newStock = Math.max(0, prevStock + delta);
                        customerProduct.stock = newStock;
                        if (customerProduct.totalQuantity !== undefined) {
                            customerProduct.totalQuantity = Math.max(0, Number(customerProduct.totalQuantity || 0) + delta);
                        }
                        await customerProduct.save();

                        await InventoryAdjustmentLog.create({
                            productId: customerProduct._id,
                            productName: customerProduct.name,
                            correctionType: delta > 0 ? "Stock In" : "Stock Out",
                            actionType: delta > 0 ? "addition" : "reduction",
                            quantity: Math.abs(delta),
                            previousStock: prevStock,
                            newStock: newStock,
                            previousDamagedStock: Number(customerProduct.damagedStock || 0),
                            newDamagedStock: Number(customerProduct.damagedStock || 0),
                            remarks: `Supplier Order #${order.orderId} Edited (${delta > 0 ? "+" : ""}${delta})`,
                            adjustedByName: req.admin?.userName || "Admin (Supplier Order Edit)",
                        });
                    }
                } catch (syncErr) {
                    console.error("Error syncing supplier order edit inventory delta:", syncErr);
                }
            }
        }

        // Inward stock into customer Product catalog if matching product exists
        if (validatedProducts && validatedProducts.length > 0) {
            for (const prod of validatedProducts) {
                try {
                    const prodName = (prod.productName || "").trim();
                    let customerProduct = null;

                    // 1. Try finding by linked supplierProductId first (if prod.productId is valid)
                    if (prod.productId && mongoose.Types.ObjectId.isValid(prod.productId)) {
                        customerProduct = await Product.findOne({ supplierProductId: prod.productId });
                    }

                    // 2. Fallback to name regex matching for legacy/unlinked products
                    if (!customerProduct && prodName) {
                        const escapedName = prodName.replace(/[-/\\^$*+?.()|[\]{}]/g, "\\$&");
                        customerProduct = await Product.findOne({
                            name: { $regex: new RegExp(`^${escapedName}$`, "i") }
                        });
                    }

                    if (customerProduct) {
                        const inwardQty = Number(prod.quantity) || 0;
                        if (inwardQty > 0) {
                            const prevStock = Number(customerProduct.stock || 0);
                            const newStock = prevStock + inwardQty;
                            customerProduct.stock = newStock;
                            if (customerProduct.totalQuantity !== undefined) {
                                customerProduct.totalQuantity = (Number(customerProduct.totalQuantity || 0)) + inwardQty;
                            }
                            await customerProduct.save();

                            await InventoryAdjustmentLog.create({
                                productId: customerProduct._id,
                                productName: customerProduct.name,
                                correctionType: "Stock In",
                                actionType: "addition",
                                quantity: inwardQty,
                                previousStock: prevStock,
                                newStock: newStock,
                                previousDamagedStock: Number(customerProduct.damagedStock || 0),
                                newDamagedStock: Number(customerProduct.damagedStock || 0),
                                remarks: `Supplier Inward Purchase Order #${order.orderId} (Supplier: ${supplierName})`,
                                adjustedByName: req.admin?.userName || "Admin (Supplier Inward)",
                            });
                        }
                    }
                } catch (syncErr) {
                    console.error("Error syncing supplier order product inward to inventory:", syncErr);
                }
            }
        }

        // Create payment record based on amountPaid
        const paymentData = {
          supplierName,
          phoneNumber: supplierMobile,
          address: supplierAddress,
          date: date ? new Date(date) : new Date(),
          orderId,
          ordersPendingAmount: totalAmount,
          taxType: taxTypeForPayment,
          remark: orderRemark
        };

        if (amountPaid > 0) {
          paymentData.paymentAmount = amountPaid;
        }

        const payment = new SupplierPayment(paymentData);
        await payment.save();

        // Update supplier's totalOrdersPendingAmount
        if (taxTypeForPayment === "withTax") {
            supplier.totalWithTaxOrdersPendingAmount = (supplier.totalWithTaxOrdersPendingAmount || 0) + order.outstandingAmount;
        } else {
            supplier.totalWithoutTaxOrdersPendingAmount = (supplier.totalWithoutTaxOrdersPendingAmount || 0) + order.outstandingAmount;
        }
        await supplier.save();

        return res.status(201).json({ 
            message: 'Supplier order created successfully', 
            data: {
                order,
                payment
            }, 
            success: true 
        });

    } catch (error) {
        return res.status(500).json({ message: "Internal server error", error: error.message, success: false });
    }
};

// Get all orders
const getAllOrders = async (req, res) => {
    try {
        const {
            page = 1,
            limit = 10,
            searchTitle = '',
            search = '',
            sortBy = 'date',
            sortOrder = 'asc',
            taxType,
            startDate,
            endDate,
            supplierId,
            supplier,
        } = req.query;

        const currentPage = parseInt(page) || 1;
        const pageSize = parseInt(limit) || 10;
        const skip = (currentPage - 1) * pageSize;

        // Build query
        const query = {};

        // Supplier filter (supports drill-down from Supplier list ?supplier=id)
        const targetSupplierId = supplierId || supplier;
        if (targetSupplierId && mongoose.Types.ObjectId.isValid(targetSupplierId)) {
            query.supplierId = new mongoose.Types.ObjectId(targetSupplierId);
        }

        // Date filter
        if (startDate || endDate) {
            query.date = {};
            if (startDate) {
                const s = new Date(startDate);
                s.setHours(0, 0, 0, 0);
                query.date.$gte = s;
            }
            if (endDate) {
                const e = new Date(endDate);
                e.setHours(23, 59, 59, 999);
                query.date.$lte = e;
            }
        }

        // Search filter
        const effectiveSearch = (searchTitle || search || "").trim();
        if (effectiveSearch) {
            query.$or = [
                { supplierName: { $regex: effectiveSearch, $options: 'i' } },
                { invoiceNumber: { $regex: effectiveSearch, $options: 'i' } },
                { orderId: { $regex: effectiveSearch, $options: 'i' } },
                { supplierMobile: { $regex: effectiveSearch, $options: 'i' } },
                { supplierEmail: { $regex: effectiveSearch, $options: 'i' } },
                { "products.productName": { $regex: effectiveSearch, $options: 'i' } }
            ];
        }

        // Add tax type filtering
        if (taxType && taxType !== "all") {
            if (taxType === "withTax") {
                query["products.withoutTax"] = false;
            } else if (taxType === "withoutTax") {
                query["products.withoutTax"] = true;
            }
        }

        // Allowed sort fields
        const allowedSortFields = ["date", "totalAmount", "amountPaid", "outstandingAmount", "supplierName", "createdAt"];
        const sortField = allowedSortFields.includes(sortBy) ? sortBy : "date";
        const direction = sortOrder === 'desc' ? -1 : 1;

        // Parallel execution for paginated orders and aggregated metrics
        const [orders, totalOrders, metrics, globalStats] = await Promise.all([
            SupplierOrder.find(query)
                .sort({ [sortField]: direction, _id: 1 })
                .skip(skip)
                .limit(pageSize)
                .populate('supplierId', 'supplier_name supplier_Mobile supplier_address supplier_email gstNumber date'),
            SupplierOrder.countDocuments(query),
            SupplierOrder.aggregate([
                { $match: query },
                {
                    $group: {
                        _id: null,
                        totalOrderAmount: { $sum: "$totalAmount" },
                        totalAmountPaid: { $sum: "$amountPaid" },
                        totalOutstandingAmount: { $sum: "$outstandingAmount" },
                    }
                }
            ]),
            SupplierOrder.aggregate([
                {
                    $facet: {
                        totalCatalogOrders: [{ $count: "count" }],
                        taxInvoiceOrders: [
                            { $match: { "products.withoutTax": false } },
                            { $group: { _id: null, count: { $sum: 1 }, total: { $sum: "$totalAmount" } } }
                        ],
                        deliveryMemoOrders: [
                            { $match: { "products.withoutTax": true } },
                            { $group: { _id: null, count: { $sum: 1 }, total: { $sum: "$totalAmount" } } }
                        ],
                        globalFinancials: [
                            {
                                $group: {
                                    _id: null,
                                    totalAmount: { $sum: "$totalAmount" },
                                    totalPaid: { $sum: "$amountPaid" },
                                    totalPending: { $sum: "$outstandingAmount" }
                                }
                            }
                        ]
                    }
                }
            ])
        ]);

        const totalPages = Math.ceil(totalOrders / pageSize) || (totalOrders === 0 ? 0 : 1);
        const facet = globalStats[0] || {};
        const summary = {
            totalOrders: facet.totalCatalogOrders?.[0]?.count || 0,
            taxInvoicesCount: facet.taxInvoiceOrders?.[0]?.count || 0,
            taxInvoicesAmount: Math.round(facet.taxInvoiceOrders?.[0]?.total || 0),
            deliveryMemosCount: facet.deliveryMemoOrders?.[0]?.count || 0,
            deliveryMemosAmount: Math.round(facet.deliveryMemoOrders?.[0]?.total || 0),
            totalOrderAmount: Math.round(facet.globalFinancials?.[0]?.totalAmount || 0),
            totalAmountPaid: Math.round(facet.globalFinancials?.[0]?.totalPaid || 0),
            totalOutstandingAmount: Math.round(facet.globalFinancials?.[0]?.totalPending || 0),
        };

        return res.status(200).json({
            message: 'Supplier orders fetched successfully',
            totalAmountPaid: metrics[0]?.totalAmountPaid || 0,
            totalOutstandingAmount: metrics[0]?.totalOutstandingAmount || 0,
            totalOrderAmount: metrics[0]?.totalOrderAmount || 0,
            data: orders,
            totalOrders,
            totalPages,
            currentPage,
            limit: pageSize,
            isNextPage: currentPage < totalPages,
            isPreviousPage: currentPage > 1,
            summary,
            success: true
        });

    } catch (error) {
        return res.status(500).json({ error: error.message, success: false });
    }
};

// Get a single order by ID
const getOrderById = async (req, res) => {
    try {
        const id = req.params.id;

        if (!mongoose.Types.ObjectId.isValid(id)) {
            return res.status(400).json({ message: 'Invalid order ID', success: false });
        }

        const order = await SupplierOrder.findById(id);

        if (!order) {
            return res.status(404).json({ message: 'Order not found', success: false });
        }
        const orderFY = getFYFromDate(order.date || order.createdAt);
        if (await isFYLocked(orderFY.yearCode)) {
            return res.status(403).json({ message: `${orderFY.displayName} is locked for audit. Cannot delete orders.`, success: false });
        }

        const supplier = await Supplier.findById(order.supplierId);

        // Calculate tax amount of products for each product
        const orderWithUpdatedProducts = await SupplierOrder.findById(id).lean();
        if (!orderWithUpdatedProducts) {
            return res.status(404).json({ message: 'Order not found', success: false });
        }

        const updatedProducts = orderWithUpdatedProducts.products.map(product => {
            const taxAmount = ((product.amount * product.taxPercentage) / 100) * product.quantity;
            const totalAmount = product.amount * product.quantity;
            return {
            ...product,
            taxAmount,
            totalAmount
            };
        });

        orderWithUpdatedProducts.products = updatedProducts;

        let totalOrdersPendingAmount = 0;
        if (orderWithUpdatedProducts.products[0].withoutTax === true) {
            totalOrdersPendingAmount = supplier ? supplier.totalWithoutTaxOrdersPendingAmount : 0;
        }
        else if (orderWithUpdatedProducts.products[0].withoutTax === false) {
            totalOrdersPendingAmount = supplier ? supplier.totalWithTaxOrdersPendingAmount : 0;
        }

       return res
         .status(200)
         .json({
           message: "Order fetched successfully",
           data: orderWithUpdatedProducts,
           totalOrdersPendingAmount,
           success: true,
         });
    } catch (error) {
       return res.status(500).json({ error: error.message, success: false });
    }
};

// Update an order by ID
const updateOrderById = async (req, res) => {
    try {
        const id = req.params.id;
        const { orderId, invoiceNumber, date, supplierId, supplierName, supplierMobile, supplierEmail, supplierAddress, gstNumber, products, totalAmount, outstandingAmount, paymentInstallments, orderRemark } = req.body;
        if (!mongoose.Types.ObjectId.isValid(id)) {
            return res.status(400).json({ message: 'Invalid order ID', success: false });
        }
        const order = await SupplierOrder.findById(id);
        if (!order) {
            return res.status(404).json({ message: 'Order not found', success: false });
        }
        const orderFY = getFYFromDate(order.date || order.createdAt);
        if (await isFYLocked(orderFY.yearCode)) {
            return res.status(403).json({ message: `${orderFY.displayName} is locked for audit. Cannot delete orders.`, success: false });
        }

        // Store the old outstanding amount and products to calculate differences
        const editOrderFY = getFYFromDate(order.date || order.createdAt);
        if (await isFYLocked(editOrderFY.yearCode)) {
            return res.status(403).json({ message: `${editOrderFY.displayName} is locked for audit. Cannot edit orders.`, success: false });
        }
        const oldOutstandingAmount = order.outstandingAmount;
        const oldProductsSnapshot = (order.products || []).map((p) => ({
            productId: p.productId ? String(p.productId) : "",
            productName: (p.productName || "").trim(),
            quantity: Number(p.quantity) || 0,
        }));

        if (orderId) {
            // Check if the new orderId already exists for a different order
            const existingOrder = await SupplierOrder.findOne({ orderId, _id: { $ne: id } });
            if (existingOrder) {
                return res.status(400).json({ message: 'Order ID already exists', success: false });
            }
            order.orderId = orderId;
        }
        if (invoiceNumber) {
            order.invoiceNumber = invoiceNumber;
        }
        if (date) {
            order.date = new Date(date);
        }
        if (supplierId) {
            if (!mongoose.Types.ObjectId.isValid(supplierId)) {
                return res.status(400).json({ message: 'Invalid Supplier ID', success: false });
            }
            const supplier = await Supplier.findById(supplierId);
            if (!supplier) {
                return res.status(404).json({ message: 'Supplier not found', success: false });
            }
            order.supplierId = supplierId;
        }
        if (supplierName) {
            order.supplierName = supplierName;
        }
        if (supplierMobile) {
            const mobileRegex = /^[0-9]{10}$/;
            if (!mobileRegex.test(supplierMobile)) {
                return res.status(400).json({ message: 'Invalid mobile number format', success: false });
            }
            order.supplierMobile = supplierMobile;
        }
        if (supplierEmail) {
            const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
            if (!emailRegex.test(supplierEmail)) {
                return res.status(400).json({ message: 'Invalid email format', success: false });
            }
            order.supplierEmail = supplierEmail;
        }
        if (supplierAddress) {
            order.supplierAddress = supplierAddress;
        }
        if (gstNumber) {
            order.gstNumber = gstNumber;
        }
        let taxTypeForPayment;
        if (products && products.length > 0) {
            let calculatedTotalAmount = 0;
            const validatedProducts = [];

            for (const product of products) {
                const { productName, quantity, amount, remark, productsTotalAmount, withoutTax, totalAmountWithTax, totalAmountWithOutTax, taxPercentage, productId } = product;

                if (!productName || !quantity || !amount || !productsTotalAmount || !totalAmountWithTax || !totalAmountWithOutTax) {
                    return res.status(400).json({ message: 'Product name, quantity, productsTotalAmount, totalAmountWithTax, totalAmountWithOutTax, and amount are required', success: false });
                }
                if (quantity <= 0) {
                    return res.status(400).json({ message: 'Quantity must be greater than zero', success: false });
                }
                if (amount < 0) {
                    return res.status(400).json({ message: 'Amount cannot be negative', success: false });
                }
                if (withoutTax === true) {
                    taxTypeForPayment = "withoutTax";
                } else {
                    taxTypeForPayment = "withTax";
                }

                // Calculate product total based on withoutTax flag
                const productTotal = amount * quantity;
                calculatedTotalAmount += productTotal;

                // Add product to validated list with withoutTax flag
                validatedProducts.push({
                    ...product,
                    withoutTax: withoutTax || false,
                    taxPercentage: taxPercentage || 0
                });
            }

            order.products = validatedProducts;
            order.totalAmount = calculatedTotalAmount;
            order.outstandingAmount = calculatedTotalAmount - (order.amountPaid || 0);
        }
        if (totalAmount) {
            if (totalAmount < 0) {
                return res.status(400).json({ message: 'Total amount cannot be negative', success: false });
            }
            order.totalAmount = totalAmount;
            order.outstandingAmount = totalAmount - (order.amountPaid || 0);
        }
        if (outstandingAmount) {
            if (outstandingAmount < 0) {
                return res.status(400).json({ message: 'Outstanding amount cannot be negative', success: false });
            }
            order.outstandingAmount = outstandingAmount;
        }
        if (paymentInstallments && Array.isArray(paymentInstallments)) {
            order.paymentInstallments = paymentInstallments;
        }
        if (orderRemark) {
            order.orderRemark = orderRemark;
        }

        await order.save();

        // Sync inventory delta when products are added, removed, or quantity changed
        if (products && Array.isArray(products)) {
            const toKey = (p) => {
                const pid = p.productId ? String(p.productId) : "";
                if (pid && mongoose.Types.ObjectId.isValid(pid)) return `id:${pid}`;
                return `name:${(p.productName || "").trim().toLowerCase()}`;
            };

            const oldMap = new Map();
            for (const p of oldProductsSnapshot) {
                const k = toKey(p);
                const prev = oldMap.get(k) || { productId: p.productId, productName: p.productName, qty: 0 };
                prev.qty += Number(p.quantity) || 0;
                oldMap.set(k, prev);
            }

            const newMap = new Map();
            for (const p of order.products || []) {
                const k = toKey(p);
                const prev = newMap.get(k) || { productId: p.productId ? String(p.productId) : "", productName: (p.productName || "").trim(), qty: 0 };
                prev.qty += Number(p.quantity) || 0;
                newMap.set(k, prev);
            }

            const allKeys = new Set([...oldMap.keys(), ...newMap.keys()]);
            for (const k of allKeys) {
                try {
                    const oldEntry = oldMap.get(k);
                    const newEntry = newMap.get(k);
                    const delta = (newEntry?.qty || 0) - (oldEntry?.qty || 0);
                    if (delta === 0) continue;

                    const prodId = newEntry?.productId || oldEntry?.productId;
                    const prodName = newEntry?.productName || oldEntry?.productName || "";
                    let customerProduct = null;

                    if (prodId && mongoose.Types.ObjectId.isValid(prodId)) {
                        customerProduct = await Product.findOne({ supplierProductId: prodId });
                    }
                    if (!customerProduct && prodName) {
                        const escapedName = prodName.replace(/[-/\\^$*+?.()|[\]{}]/g, "\\$&");
                        customerProduct = await Product.findOne({
                            name: { $regex: new RegExp(`^${escapedName}$`, "i") },
                        });
                    }

                    if (customerProduct) {
                        const prevStock = Number(customerProduct.stock || 0);
                        const newStock = Math.max(0, prevStock + delta);
                        customerProduct.stock = newStock;
                        if (customerProduct.totalQuantity !== undefined) {
                            customerProduct.totalQuantity = Math.max(0, Number(customerProduct.totalQuantity || 0) + delta);
                        }
                        await customerProduct.save();

                        await InventoryAdjustmentLog.create({
                            productId: customerProduct._id,
                            productName: customerProduct.name,
                            correctionType: delta > 0 ? "Stock In" : "Stock Out",
                            actionType: delta > 0 ? "addition" : "reduction",
                            quantity: Math.abs(delta),
                            previousStock: prevStock,
                            newStock: newStock,
                            previousDamagedStock: Number(customerProduct.damagedStock || 0),
                            newDamagedStock: Number(customerProduct.damagedStock || 0),
                            remarks: `Supplier Order #${order.orderId} Edited (${delta > 0 ? "+" : ""}${delta})`,
                            adjustedByName: req.admin?.userName || "Admin (Supplier Order Edit)",
                        });
                    }
                } catch (syncErr) {
                    console.error("Error syncing supplier order edit inventory delta:", syncErr);
                }
            }
        }

        // Find the supplier to update totalOrdersPendingAmount
        const supplier = await Supplier.findById(order.supplierId);
        if (supplier) {
            // Calculate the difference in outstanding amount
            const outstandingAmountDifference = order.outstandingAmount - oldOutstandingAmount;
            if (taxTypeForPayment === "withTax") {
                supplier.totalWithTaxOrdersPendingAmount = (supplier.totalWithTaxOrdersPendingAmount || 0) + outstandingAmountDifference;
            } else if (taxTypeForPayment === "withoutTax") {
                supplier.totalWithoutTaxOrdersPendingAmount = (supplier.totalWithoutTaxOrdersPendingAmount || 0) + outstandingAmountDifference;
            }
            await supplier.save();

            const paymentsToUpdate = await SupplierPayment.find({ 
                orderId: order.orderId,
                taxType: taxTypeForPayment === "withTax" ? "withTax" : "withoutTax"
            });
            // Update related payments ordersPendingAmount
            if (outstandingAmountDifference !== 0) {
                for (const payment of paymentsToUpdate) {
                    if (payment.ordersPendingAmount !== undefined && payment.ordersPendingAmount !== null) {
                        payment.ordersPendingAmount += outstandingAmountDifference;
                        await payment.save();
                    }
                }
            }
            if (orderRemark) {
                paymentsToUpdate.forEach(async (payment) => {
                    payment.remark = orderRemark;
                    await payment.save();
                });
            }
        }

        res.status(200).json({ message: 'Order updated successfully', data: order, success: true });
    } catch (error) {
        console.error('Error updating order:', error);
        res.status(500).json({ message: 'Internal server error', error: error.message, success: false });
    }
};

// Delete an order by ID
const deleteOrderById = async (req, res) => {
    try {
        const id = req.params.id;
        if (!mongoose.Types.ObjectId.isValid(id)) {
            return res.status(400).json({ message: 'Invalid order ID', success: false });
        }

        // Find the order first to get supplier details
        const order = await SupplierOrder.findById(id);
        if (!order) {
            return res.status(404).json({ message: 'Order not found', success: false });
        }
        const orderFY = getFYFromDate(order.date || order.createdAt);
        if (await isFYLocked(orderFY.yearCode)) {
            return res.status(403).json({ message: `${orderFY.displayName} is locked for audit. Cannot delete orders.`, success: false });
        }

        // Find the supplier
        const supplier = await Supplier.findById(order.supplierId);
        if (!supplier) {
            return res.status(404).json({ message: 'Supplier not found', success: false });
        }

        // Update supplier's pending amounts based on order type
        if (order.products[0].withoutTax === false) {
            // For orders with tax
            supplier.totalWithTaxOrdersPendingAmount = Math.max(0, (supplier.totalWithTaxOrdersPendingAmount || 0) - order.outstandingAmount);
        } else if (order.products[0].withoutTax === true) {
            // For orders without tax
            supplier.totalWithoutTaxOrdersPendingAmount = Math.max(0, (supplier.totalWithoutTaxOrdersPendingAmount || 0) - order.outstandingAmount);
        }

        // Save the updated supplier
        await supplier.save();

        // Delete all payments associated with this order's invoice number
        const deletedPayments = await SupplierPayment.deleteMany({ 
          orderId: order.orderId,
        });

        // Reverse inventory stock for deleted order products
        for (const prod of order.products || []) {
            try {
                const qty = Number(prod.quantity) || 0;
                if (qty <= 0) continue;
                const prodName = (prod.productName || "").trim();
                let customerProduct = null;

                if (prod.productId && mongoose.Types.ObjectId.isValid(prod.productId)) {
                    customerProduct = await Product.findOne({ supplierProductId: prod.productId });
                }
                if (!customerProduct && prodName) {
                    const escapedName = prodName.replace(/[-/\\^$*+?.()|[\]{}]/g, "\\$&");
                    customerProduct = await Product.findOne({
                        name: { $regex: new RegExp(`^${escapedName}$`, "i") },
                    });
                }

                if (customerProduct) {
                    const prevStock = Number(customerProduct.stock || 0);
                    const newStock = Math.max(0, prevStock - qty);
                    customerProduct.stock = newStock;
                    if (customerProduct.totalQuantity !== undefined) {
                        customerProduct.totalQuantity = Math.max(0, Number(customerProduct.totalQuantity || 0) - qty);
                    }
                    await customerProduct.save();

                    await InventoryAdjustmentLog.create({
                        productId: customerProduct._id,
                        productName: customerProduct.name,
                        correctionType: "Stock Out",
                        actionType: "reduction",
                        quantity: qty,
                        previousStock: prevStock,
                        newStock: newStock,
                        previousDamagedStock: Number(customerProduct.damagedStock || 0),
                        newDamagedStock: Number(customerProduct.damagedStock || 0),
                        remarks: `Supplier Order #${order.orderId} Deleted`,
                        adjustedByName: req.admin?.userName || "Admin (Supplier Order Delete)",
                    });
                }
            } catch (revErr) {
                console.error("Error reversing stock on supplier order delete:", revErr);
            }
        }

        // Delete the order
        await SupplierOrder.findByIdAndDelete(id);

        return res.status(200).json({ 
            message: 'Order and associated payments deleted successfully', 
            success: true,
            data: {
                supplier: {
                    name: supplier.supplier_name,
                    phone: supplier.supplier_Mobile,
                    totalWithTaxOrdersPendingAmount: supplier.totalWithTaxOrdersPendingAmount,
                    totalWithoutTaxOrdersPendingAmount: supplier.totalWithoutTaxOrdersPendingAmount
                },
                deletedPaymentsCount: deletedPayments.deletedCount
            }
        });
    } catch (error) {
        console.error('Error deleting order:', error);
        return res.status(500).json({ 
            message: 'Internal server error', 
            error: error.message, 
            success: false 
        });
    }
};

// Add Supplier Order Payment
const addSupplierOrderPayment = async (req, res) => {
  try {
    const {
      supplierName,
      phoneNumber,
      address,
      paymentAmount,
      paymentMode,
      withoutTax,
      remark,
      date,
      invoiceNumber
    } = req.body;

    // Validate required fields
    if (!supplierName || !phoneNumber || !paymentAmount || !paymentMode || withoutTax === undefined) {
      return res.status(400).json({
        message: "Missing required fields: supplierName, phoneNumber, paymentAmount, paymentMode, withoutT",
        success: false,
      });
    }

    // Find the supplier
    const supplier = await Supplier.findOne({ supplier_Mobile: phoneNumber });
    if (!supplier) {
      return res.status(404).json({
        message: "Supplier not found",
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

    // Check if payment amount exceeds total pending amount
    if (withoutTax) {
      if (paymentAmount > supplier.totalWithoutTaxOrdersPendingAmount) {
        return res.status(400).json({
          message: `Payment amount exceeds total pending amount of ${supplier.totalWithoutTaxOrdersPendingAmount}`,
          success: false,
        });
      }
    } else {
      if (paymentAmount > supplier.totalWithTaxOrdersPendingAmount) {
        return res.status(400).json({
          message: `Payment amount exceeds total pending amount of ${supplier.totalWithTaxOrdersPendingAmount}`,
          success: false,
        });
      }
    }

    // Create new payment
    const payment = new SupplierPayment({
      supplierName,
      phoneNumber,
      address,
      paymentAmount,
      paymentMode,
      taxType: withoutTax ? "withoutTax" : "withTax",
      remark,
      invoiceNumber,
      date: date ? new Date(date) : new Date(),
    });

    // Save payment
    await payment.save();

    // Update supplier's total pending amount
    if (withoutTax) {
      supplier.totalWithoutTaxOrdersPendingAmount = (supplier.totalWithoutTaxOrdersPendingAmount || 0) - paymentAmount;
    } else {
      supplier.totalWithTaxOrdersPendingAmount = (supplier.totalWithTaxOrdersPendingAmount || 0) - paymentAmount;
    }
    await supplier.save();

    return res.status(201).json({
      message: "Payment added successfully",
      payment,
      supplier,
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

const addSupplierOrderWithTaxPayment = async (req, res) => {
  try {
    const {
      supplierName,
      phoneNumber,
      address,
      paymentAmount,
      paymentMode,
      remark,
      invoiceNumber
    } = req.body;

    // Validate required fields
    if (!supplierName || !phoneNumber || !paymentAmount || !paymentMode || !invoiceNumber) {
      return res.status(400).json({
        message: "Missing required fields: supplierName, phoneNumber, paymentAmount, paymentMode, and invoiceNumber",
        success: false,
      });
    }

    // Find the supplier
    const supplier = await Supplier.findOne({ supplier_Mobile: phoneNumber });
    if (!supplier) {
      return res.status(404).json({
        message: "Supplier not found",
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

    // Check if payment amount exceeds total pending amount
    if (paymentAmount > supplier.totalWithTaxOrdersPendingAmount) {
      return res.status(400).json({
        message: `Payment amount exceeds total pending amount of ${supplier.totalWithTaxOrdersPendingAmount}`,
        success: false,
      });
    }

    // Create new payment
    const payment = new SupplierPayment({
      supplierName,
      phoneNumber,
      address,
      paymentAmount,
      paymentMode,
      remark,
      invoiceNumber,
      date: new Date()
    });

    // Save payment
    await payment.save();

    // Update supplier's total pending amount
    supplier.totalWithTaxOrdersPendingAmount = (supplier.totalWithTaxOrdersPendingAmount || 0) - paymentAmount;
    await supplier.save();

    return res.status(201).json({
      message: "With tax Payment added successfully",
      payment,
      supplier,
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

const addSupplierOrderWithoutTaxPayment = async (req, res) => {
  try {
    const {
      supplierName,
      phoneNumber,
      address,
      paymentAmount,
      paymentMode,
      remark,
      invoiceNumber
    } = req.body;

    // Validate required fields
    if (!supplierName || !phoneNumber || !paymentAmount || !paymentMode || !invoiceNumber) {
      return res.status(400).json({
        message: "Missing required fields: supplierName, phoneNumber, paymentAmount, paymentMode, and invoiceNumber",
        success: false,
      });
    }

    // Find the supplier
    const supplier = await Supplier.findOne({ supplier_Mobile: phoneNumber });
    if (!supplier) {
      return res.status(404).json({
        message: "Supplier not found",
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

    // Check if payment amount exceeds total pending amount
    if (paymentAmount > supplier.totalWithoutTaxOrdersPendingAmount) {
      return res.status(400).json({
        message: `Payment amount exceeds total pending amount of ${supplier.totalOrdersPendingAmount}`,
        success: false,
      });
    }

    // Create new payment
    const payment = new SupplierPayment({
      supplierName,
      phoneNumber,
      address,
      paymentAmount,
      paymentMode,
      taxType: "withoutTax",
      remark,
      invoiceNumber,
      date: new Date()
    });

    // Save payment
    await payment.save();

    // Update supplier's total pending amount
    supplier.totalWithoutTaxOrdersPendingAmount = (supplier.totalWithoutTaxOrdersPendingAmount || 0) - paymentAmount;
    await supplier.save();

    return res.status(201).json({
      message: "Without tax Payment added successfully",
      payment,
      supplier,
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

// Get All Supplier Payments
const getAllSupplierPayments = async (req, res) => {
  try {
    const page = parseInt(req.query.page) || 1;
    const limit = parseInt(req.query.limit) || 10;
    const skip = (page - 1) * limit;
    const { searchSupplierName } = req.query;

    // Build query
    const query = {};
    if (searchSupplierName) {
      query.supplierName = { $regex: searchSupplierName, $options: 'i' };
    }

    // Get total count
    const totalPayments = await SupplierPayment.countDocuments(query);

    // Get paginated payments
    const payments = await SupplierPayment.find(query)
      .sort({ date: -1 })
      .skip(skip)
      .limit(limit);

    // Format response
    const formattedPayments = payments.map(payment => ({
      paymentId: payment._id,
      invoiceNumber: payment.invoiceNumber,
      supplierName: payment.supplierName,
      phoneNumber: payment.phoneNumber,
      address: payment.address,
      paymentAmount: payment.paymentAmount,
      paymentMode: payment.paymentMode,
      remark: payment.remark,
      date: payment.date
    }));

    res.status(200).json({
      message: "All supplier payments retrieved successfully",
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

    const payment = await SupplierPayment.findById(paymentId);
    if (!payment) {
      return res.status(404).json({
        message: "Payment not found",
        success: false,
      });
    }

    // Find the supplier
    const supplier = await Supplier.findOne({ supplier_Mobile: payment.phoneNumber });
    if (!supplier) {
      return res.status(404).json({
        message: "Supplier not found",
        success: false,
      });
    }

    res.status(200).json({
      message: "Payment retrieved successfully",
      payment,
      supplier: {
        name: supplier.supplier_name,
        phone: supplier.supplier_Mobile,
        email: supplier.supplier_email,
        address: supplier.supplier_address,
        totalOrdersPendingAmount: supplier.totalOrdersPendingAmount
      },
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

// Update Payment
const updatePayment = async (req, res) => {
  try {
    const { paymentId } = req.params;
    const {
      supplierName,
      phoneNumber,
      address,
      paymentAmount,
      paymentMode,
      remark,
      invoiceNumber
    } = req.body;

    if (!mongoose.Types.ObjectId.isValid(paymentId)) {
      return res.status(400).json({
        message: "Invalid paymentId",
        success: false,
      });
    }

    const payment = await SupplierPayment.findById(paymentId);
    if (!payment) {
      return res.status(404).json({
        message: "Payment not found",
        success: false,
      });
    }

    // Find the supplier
    const supplier = await Supplier.findOne({ supplier_Mobile: payment.phoneNumber });
    if (!supplier) {
      return res.status(404).json({
        message: "Supplier not found",
        success: false,
      });
    }

    // If payment amount is being updated
    if (paymentAmount) {
      if (paymentAmount <= 0) {
        return res.status(400).json({
          message: "Payment amount must be greater than 0",
          success: false,
        });
      }

      // Calculate the difference in payment amount
      const amountDifference = paymentAmount - payment.paymentAmount;
      
      // Check if new total would exceed supplier's total pending amount
      if (amountDifference > supplier.totalOrdersPendingAmount) {
        return res.status(400).json({
          message: `Payment amount difference exceeds supplier's total pending amount of ${supplier.totalOrdersPendingAmount}`,
          success: false,
        });
      }

      // Update supplier's total pending amount
      supplier.totalOrdersPendingAmount = (supplier.totalOrdersPendingAmount || 0) - amountDifference;
      await supplier.save();
      
      // Update payment amount
      payment.paymentAmount = paymentAmount;
    }

    // Update other payment fields
    if (supplierName) payment.supplierName = supplierName;
    if (phoneNumber) payment.phoneNumber = phoneNumber;
    if (address) payment.address = address;
    if (paymentMode) payment.paymentMode = paymentMode;
    if (remark) payment.remark = remark;
    if (invoiceNumber) payment.invoiceNumber = invoiceNumber;

    await payment.save();

    res.status(200).json({
      message: "Payment updated successfully",
      payment,
      supplier,
      success: true,
    });
  } catch (error) {
    console.error("Error updating payment:", error);
    res.status(500).json({
      message: "Internal server error",
      error: error.message,
      success: false,
    });
  }
};

// Delete Payment
const deletePayment = async (req, res) => {
    try {
        const { paymentId } = req.params;

        if (!mongoose.Types.ObjectId.isValid(paymentId)) {
            return res.status(400).json({
                message: "Invalid paymentId",
                success: false,
            });
        }

        const payment = await SupplierPayment.findById(paymentId);
        if (!payment) {
            return res.status(404).json({
                message: "Payment not found",
                success: false,
            });
        }

        // Find the supplier
        const supplier = await Supplier.findOne({ supplier_Mobile: payment.phoneNumber });
        if (!supplier) {
            return res.status(404).json({
                message: "Supplier not found",
                success: false,
            });
        }

        // Update supplier's total pending amount
        const amountToRevert = payment.paymentAmount || 0;

        if (amountToRevert > 0) {
          if (payment.taxType === "withTax") {
            if (supplier.totalWithTaxOrdersPendingAmount > 0) {
              const addable = Math.min(amountToRevert, supplier.totalWithTaxOrdersPendingAmount);
              supplier.totalWithTaxOrdersPendingAmount += addable;
            }
          } else {
            if (supplier.totalWithoutTaxOrdersPendingAmount > 0) {
              const addable = Math.min(amountToRevert, supplier.totalWithoutTaxOrdersPendingAmount);
              supplier.totalWithoutTaxOrdersPendingAmount += addable;
            }
          }
          await supplier.save();
        }

        // Decide whether to delete or just set paymentAmount to 0
        if (payment.ordersPendingAmount) {
          // Just update paymentAmount to 0
          payment.paymentAmount = 0;
          await payment.save();
    
          return res.status(200).json({
            message: "Payment amount set to 0 instead of deletion (ordersPendingAmount present)",
            supplier,
            updatedPayment: payment,
            success: true,
          });
        } else {
          // Delete the payment
          await SupplierPayment.findByIdAndDelete(paymentId);
    
          return res.status(200).json({
            message: "Payment deleted successfully",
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

// Get Supplier Order IDs
const getSupplierOrderIds = async (req, res) => {
  try {
    const { supplierId } = req.params;

    // Validate supplierId
    if (!supplierId) {
      return res.status(400).json({
        message: "supplierId is required",
        success: false,
      });
    }

    if (!mongoose.Types.ObjectId.isValid(supplierId)) {
      return res.status(400).json({
        message: "Invalid supplierId",
        success: false,
      });
    }

    // Check if supplier exists
    const supplierExists = await Supplier.findById(supplierId);
    if (!supplierExists) {
      return res.status(404).json({
        message: "Supplier not found",
        success: false,
      });
    }

    // Get orders with only necessary fields
    const orders = await SupplierOrder.find({ supplierId })
      .select('orderId')
      .sort({ createdAt: -1 })
      .lean();

    res.status(200).json({
      message: "Supplier order IDs retrieved successfully",
      orders,
      success: true,
    });
  } catch (error) {
    console.error("Error fetching supplier order IDs:", error);
    res.status(500).json({
      message: "Internal server error",
      error: error.message,
      success: false,
    });
  }
};

// Get All Suppliers with Specific Fields
const getAllSuppliersWithSpecificFields = async (req, res) => {
    try {
        const suppliers = await Supplier.find({}, { _id: 1, supplier_name: 1, supplier_email: 1, gstNumber: 1, supplier_address: 1, supplier_Mobile: 1, totalWithTaxOrdersPendingAmount: 1, totalWithoutTaxOrdersPendingAmount: 1 });
        return res.status(200).json({ success: true, message: "Suppliers list fetched successfully", data: suppliers });
    } catch (error) {
        res.status(500).json({ message: 'Server error', error: error.message, success: false });
    }
};

// Get Supplier Order Summary
const supplierOrderSummary = async (req, res) => {
  try {
    const { startDate, endDate, page = 1, limit = 10, searchSupplierName, taxType } = req.query;
    const skip = (parseInt(page) - 1) * parseInt(limit);
    
    // Build date filter
    let dateFilter = {};
    let nameFilterForSupplier = {};
    const matchStage = {};
    if (startDate || endDate) {
      dateFilter.date = {};
      if (startDate) {
        const start = new Date(startDate);

        // Ensure nested objects are initialized
        dateFilter.date = dateFilter.date || {};
        dateFilter.date.$gte = start;

        nameFilterForSupplier.date = nameFilterForSupplier.date || {};
        nameFilterForSupplier.date.$gte = start;

        matchStage.date = matchStage.date || {};
        matchStage.date.$gte = start;
      }

      if (endDate) {
        const endDateTime = new Date(endDate);
        endDateTime.setHours(23, 59, 59, 999);

        // Ensure nested objects are initialized
        dateFilter.date = dateFilter.date || {};
        dateFilter.date.$lte = endDateTime;

        nameFilterForSupplier.date = nameFilterForSupplier.date || {};
        nameFilterForSupplier.date.$lte = endDateTime;

        matchStage.date = matchStage.date || {};
        matchStage.date.$lte = endDateTime;
      }
    }
    if (taxType) {
      if (taxType === "withTax") {
        dateFilter["products.withoutTax"] = false;
      } else if (taxType === "withoutTax") {
        dateFilter["products.withoutTax"] = true;
      }
    }

    // Add supplier name search
    if (searchSupplierName) {
      dateFilter.supplierName = { $regex: searchSupplierName, $options: 'i' };
    }

    //validate date filter
    if (startDate && endDate && new Date(startDate) > new Date(endDate)) {
      return res.status(400).json({
        message: "Invalid date range",
        success: false,
      });
    }

    // Get total orders count
    const totalOrders = await SupplierOrder.countDocuments(dateFilter);

    // Get total amount paid from orders
    const totalAmountPaid = await SupplierOrder.aggregate([
      { $match: dateFilter },
      { $group: { 
        _id: null, 
        total: { $sum: { $round: ["$amountPaid", 2] } } 
      }}
    ]);
    if (taxType) {
      matchStage.taxType = taxType; // Only add if taxType is provided
    }
    if (searchSupplierName) {
      matchStage.supplier_name = { $regex: searchSupplierName, $options: 'i' };
      nameFilterForSupplier = { supplier_name: { $regex: searchSupplierName, $options: 'i' } };
    }

    // Get total amount paid from payments
    const totalPaymentsReceived = await SupplierPayment.aggregate([
      { $match: matchStage },
      { $group: {
        _id: null,
        total: { $sum: { $round: ["$paymentAmount", 2] } }
      }}
    ]);

    // Get total tax invoice amount (products with tax)
    const totalTaxInvoiceResult = await SupplierOrder.aggregate([
      { $match: { ...dateFilter, "products.withoutTax": false } }, // Only orders where at least one product is with tax
      { $group: {
        _id: null,
        total: { $sum: { $round: ["$totalAmount", 2] } }
      }}
    ]);

    // Get total delivery memo amount (products without tax)
    const deliveryMemoResult = await SupplierOrder.aggregate([
      { $match: { ...dateFilter, "products.withoutTax": true } }, // Only orders where at least one product is without tax
      { $group: {
        _id: null,
        total: { $sum: { $round: ["$totalAmount", 2] } }
      }}
    ]);

    // Determine the correct field based on taxType
    let pendingAmountField;
    if (taxType === "withTax") {
      pendingAmountField = "totalWithTaxOrdersPendingAmount";
    } else if (taxType === "withoutTax") {
      pendingAmountField = "totalWithoutTaxOrdersPendingAmount";
    }

    // find orders after fulteration without skip and limit and project supplierId and date
    const ordersWithoutPagination = await SupplierOrder.aggregate([
      { $match: dateFilter },
      { $project: { supplierId: 1, date: 1 } }
    ]);
    // Get total outstanding amount
    const totalOutstandingAmount = await Supplier.aggregate([
      { $match: {
        _id: { $in: ordersWithoutPagination.map(order => order.supplierId) },
        ...nameFilterForSupplier,
        [pendingAmountField]: { $gt: 0 },
      } },
      { $group: { 
        _id: null, 
        total: { $sum: { $round: [`$${pendingAmountField}`, 2] } } 
      }}
    ]);

    // Get paginated orders
    const sortDir = (req.query.sortOrder === "desc" || req.query.sort === "desc") ? -1 : 1;
    const orders = await SupplierOrder.find(dateFilter)
      .sort({ date: sortDir, _id: sortDir })
      .skip(skip)
      .limit(parseInt(limit))
      .populate('supplierId', 'date supplier_name supplier_Mobile supplier_address supplier_email gstNumber');

    // Calculate total amount received from both orders and payments
    const totalAmountFromOrders = totalAmountPaid[0]?.total || 0;
    const totalAmountFromPayments = totalPaymentsReceived[0]?.total || 0;
    const totalAmountReceivedCombined = totalAmountFromPayments;

    res.status(200).json({
      message: "Supplier order summary retrieved successfully",
      success: true,
      summary: {
        totalOrdersProcessed: totalOrders,
        totalAmountPaid: totalAmountReceivedCombined,
        totalTaxInvoiceAmount: totalTaxInvoiceResult[0]?.total || 0,
        totalDeliveryMemoAmount: deliveryMemoResult[0]?.total || 0,
        totalOutstandingAmount: totalOutstandingAmount[0]?.total || 0,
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
    console.error("Error in supplier order summary:", error);
    res.status(500).json({
      message: "Internal server error",
      error: error.message,
      success: false,
    });
  }
};

// View Supplier Order Summary Details
const viewSupplierOrderSummaryDetails = async (req, res) => {
  try {
    const { orderId } = req.params;
 
    // Validate order ID
    if (!orderId || !mongoose.Types.ObjectId.isValid(orderId)) {
      return res.status(400).json({
        message: "Valid Order ID is required",
        success: false,
      });
    }
 
    // Fetch the order
    const order = await SupplierOrder.findById(orderId)
      .populate('supplierId', 'supplier_name supplier_Mobile supplier_address supplier_email gstNumber');
 
    if (!order) {
      return res.status(404).json({
        message: "Order not found",
        success: false,
      });
    }
 
    // Prepare product details
    const productDetails = [];
    order.products.forEach((item, index) => {
      productDetails.push({
        "SR.No": index + 1,
        "Product Name": item.productName || "Unknown Product",
        "Quantity": item.quantity,
        "Unit Price": item.amount,
        "Total Amount": item.amount * item.quantity,
        "Tax Percentage": item.taxPercentage || 0,
        "Tax Amount": ((item.amount * item.taxPercentage) / 100) * item.quantity || 0
      });
    });
 
    const paidAmount = order.amountPaid || 0; 
    const outstandingAmount = order.outstandingAmount || 0;
    const totalAmount = order.totalAmount || 0;
 
    // Response formatting
    const response = {
      "Supplier Name": order.supplierName || "Not provided",
      "Phone Number": order.supplierMobile || "Not provided",
      "Address": order.supplierAddress || "Not provided",
      "Email": order.supplierEmail || "Not provided",
      "GST Number": order.gstNumber || "Not provided",
      "Invoice Number": order.invoiceNumber || "Not provided",
      "Order ID": order.orderId || "Not provided",
      "Product Details": productDetails,
      "Total Amount": totalAmount.toFixed(2),
      "Paid Amount": paidAmount.toFixed(2),
      "Outstanding Amount": outstandingAmount.toFixed(2),
      "Payment Installments": order.paymentInstallments.map(installment => ({
        amount: installment.amount.toFixed(2),
        date: new Date(installment.date).toLocaleDateString(),
        mode: installment.mode || "Not specified",
        remark: installment.remark || ""
      }))
    };
 
    return res.status(200).json({
      message: "Supplier order summary retrieved successfully",
      data: response,
      success: true,
    });
  } catch (error) {
    console.error("Error fetching supplier order summary:", error);
    return res.status(500).json({
      message: "Internal server error",
      error: error.message,
      success: false,
    });
  }
};

// Get Supplier Order Invoice Details for Printing & Preview
const getSupplierOrderInvoice = async (req, res) => {
  try {
    const { invoiceId, orderId } = req.params;
    const lookupId = (invoiceId || orderId || "").toString().trim();

    if (!lookupId) {
      return res.status(400).json({
        message: "Invoice number or Order ID is required",
        success: false,
      });
    }

    // Lookup by invoiceNumber, orderId, or MongoDB _id
    const query = [
      { invoiceNumber: lookupId },
      { orderId: lookupId },
    ];
    if (mongoose.Types.ObjectId.isValid(lookupId)) {
      query.unshift({ _id: new mongoose.Types.ObjectId(lookupId) });
    }

    const order = await SupplierOrder.findOne({ $or: query })
      .populate("supplierId", "supplier_name supplier_Mobile supplier_address supplier_email gstNumber")
      .populate("products.productId", "category name model");

    if (!order) {
      return res.status(404).json({
        message: `Supplier order with identifier '${lookupId}' not found`,
        success: false,
      });
    }

    const supplier = order.supplierId;
    const userDetails = {
      name: order.supplierName || supplier?.supplier_name || "N/A",
      phone: order.supplierMobile || supplier?.supplier_Mobile || "N/A",
      email: order.supplierEmail || supplier?.supplier_email || "N/A",
      address: order.supplierAddress || supplier?.supplier_address || "N/A",
      gstNumber: order.gstNumber || supplier?.gstNumber || "URP",
    };

    let calculatedSubtotal = 0;
    let calculatedTax = 0;
    const products = (order.products || []).map((p) => {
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
    const grandTotal = Number(order.totalAmount) || (finalPrice + taxAmount);
    const paidAmount = Number(order.amountPaid) || 0;
    const pendingAmount =
      Number(order.outstandingAmount) !== undefined && !isNaN(Number(order.outstandingAmount))
        ? Number(order.outstandingAmount)
        : Math.max(0, grandTotal - paidAmount);

    const amountPaid =
      order.paymentInstallments && order.paymentInstallments.length > 0
        ? order.paymentInstallments.map((inst, i) => ({
            amount: inst.amount,
            date: inst.date,
            mode: inst.mode || "Payment",
            remark: inst.remark || "",
          }))
        : paidAmount > 0
        ? [{ amount: paidAmount, date: order.date || order.createdAt }]
        : [];

    const result = {
      invoiceNo: order.invoiceNumber || order.orderId,
      orderId: order.orderId,
      invoiceDate: order.date || order.createdAt,
      userDetails,
      products,
      finalPrice,
      taxAmount,
      totalAmount: grandTotal,
      amountPaid,
      pendingAmount,
      withoutTax: isAllWithoutTax,
      orderRemark: order.orderRemark || "",
    };

    return res.status(200).json({
      message: "Supplier order invoice retrieved successfully",
      result,
      data: result,
      success: true,
    });
  } catch (error) {
    console.error("Error fetching supplier order invoice:", error);
    return res.status(500).json({
      message: "Internal server error while fetching supplier invoice",
      error: error.message,
      success: false,
    });
  }
};

// Delete Supplier Order
const deleteOrder = async (req, res) => {
  try {
    const { orderId } = req.params; // Extract orderId from request parameters
    
    // Validate orderId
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

    // Find and delete the order
    const deletedOrder = await SupplierOrder.findByIdAndDelete(orderId);

    if (!deletedOrder) {
      return res.status(404).json({
        message: "Order not found",
        success: false,
      });
    }

    // Delete associated payments
    await SupplierPayment.deleteMany({ orderId: orderId });

    return res.status(200).json({
      message: "Order deleted successfully",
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

// Get all suppliers from payments
const getAllSuppliersFromPayments = async (req, res) => {
  try {
    const { page = 1, limit = 10, search, taxType, sortBy = 'pending', sortOrder = 'desc' } = req.query;
    const currentPage = Number(page);
    const itemsPerPage = Number(limit);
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

    // Build search query
    let query = {};
    if (search) {
      query = {
        $or: [
          { supplier_name: { $regex: search, $options: 'i' } },
          { supplier_Mobile: { $regex: search, $options: 'i' } }
        ]
      };
    }

    // Determine sort stage
    let sortStage = { sortPending: -1 };
    if (sortBy === 'name') {
      sortStage = { supplier_name: sortOrder === 'asc' ? 1 : -1 };
    } else if (sortBy === 'pending') {
      sortStage = { sortPending: sortOrder === 'asc' ? 1 : -1 };
    } else if (sortBy === 'createdAt') {
      sortStage = { _id: sortOrder === 'asc' ? 1 : -1 };
    }

    // Find suppliers: first sort all, then paginate in JS
    let allSuppliers = await Supplier.aggregate([
      { $match: query },
      {
        $addFields: {
          sortPending: { $ifNull: [`$${pendingAmountField}`, 0] }
        }
      },
      { $sort: sortStage },
      {
        $project: {
          supplier_name: 1,
          supplier_Mobile: 1,
          supplier_email: 1,
          gstNumber: 1,
          supplier_address: 1,
          [pendingAmountField]: 1
        }
      }
    ]);
    // Now paginate in JS
    const suppliers = allSuppliers.slice(skip, skip + itemsPerPage);

    // check if payment is present in SupplierPayment collection
    const totalAdvanceAmountOfSupplier = await SupplierPayment.aggregate([
      {
        $match: {
          phoneNumber: { $in: suppliers.map(supplier => supplier.supplier_Mobile) },
          taxType: taxType || "withTax"
        }
      },
      {
        $group: {
          _id: "$phoneNumber",
          totalAdvanceAmount: { $sum: "$paymentAmount" }
        }
      }
    ]);

    // Format suppliers with totalOrdersPendingAmount based on taxType
    const formattedSuppliers = await Promise.all(suppliers.map(async supplier => {
      const payments = await SupplierPayment.find({ phoneNumber: supplier.supplier_Mobile, taxType: taxType || "withTax" });

      let totalPayments = 0;
      let totalOrdersPendingAmount = 0;

      payments.forEach(payment => {
        totalPayments += payment.paymentAmount || 0;
        if (payment.ordersPendingAmount !== undefined && payment.ordersPendingAmount !== null) {
          totalOrdersPendingAmount += payment.ordersPendingAmount;
        }
      });

      const advanceAmount = totalPayments - totalOrdersPendingAmount;

      return {
        ...supplier,
        totalOrdersPendingAmount: supplier[pendingAmountField] || 0,
        totalAdvanceAmount: advanceAmount > 0 ? advanceAmount : 0
      };
    }));

    // Get total count
    const total = await Supplier.countDocuments(query);
    const totalPages = Math.ceil(total / itemsPerPage);

    // Compute summary metrics across all matched suppliers
    let suppliersWithPendingCount = 0;
    let totalPendingSum = 0;
    allSuppliers.forEach(s => {
      const amt = Number(s[pendingAmountField]) || 0;
      if (amt > 0) suppliersWithPendingCount++;
      totalPendingSum += amt;
    });

    const advanceAggregate = await SupplierPayment.aggregate([
      {
        $match: {
          taxType: taxType || "withTax"
        }
      },
      {
        $group: {
          _id: null,
          totalPayments: { $sum: "$paymentAmount" },
          totalOrdersPending: { $sum: { $ifNull: ["$ordersPendingAmount", 0] } }
        }
      }
    ]);
    const totalPaymentsAgg = advanceAggregate[0]?.totalPayments || 0;
    const totalOrdersPendingAgg = advanceAggregate[0]?.totalOrdersPending || 0;
    const totalAdvanceCalc = totalPaymentsAgg > totalOrdersPendingAgg ? (totalPaymentsAgg - totalOrdersPendingAgg) : 0;

    const summary = {
      totalSuppliers: total,
      suppliersWithPending: suppliersWithPendingCount,
      totalPendingAmount: Math.round(totalPendingSum),
      totalAdvanceAmount: Math.round(totalAdvanceCalc)
    };

    res.status(200).json({
      success: true,
      data: formattedSuppliers,
      summary,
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
    console.error("Error in getAllSuppliersFromPayments:", error);
    res.status(500).json({
      success: false,
      message: "Internal server error",
      error: error.message
    });
  }
};

// Get all payments for a specific supplier
const getSupplierPayments = async (req, res) => {
  try {
    const { supplierId } = req.params;
    const { page = 1, limit = 10, taxType, startDate, endDate, detailsType } = req.query;
    const currentPage = Number(page);
    const itemsPerPage = Number(limit);
    const skip = (currentPage - 1) * itemsPerPage;

    // Validate supplierId
    if (!mongoose.Types.ObjectId.isValid(supplierId)) {
      return res.status(400).json({
        success: false,
        message: "Invalid supplier ID"
      });
    }

    // Check if supplier exists
    const supplier = await Supplier.findById(supplierId);
    if (!supplier) {
      return res.status(404).json({
        success: false,
        message: "Supplier not found"
      });
    }
    if (!taxType || (taxType !== "withTax" && taxType !== "withoutTax")) {
      return res.status(400).json({
        message: "Invalid or missing taxType. Must be 'withTax' or 'withoutTax'.",
        success: false,
      });
    }
    // Validate detailsType
    if (!detailsType && detailsType !== "withDetails" && detailsType !== "withoutDetails") {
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

    // Sort by date and _id for stable ordering
    const sortDir = (req.query.sortOrder === "desc" || req.query.sort === "desc") ? -1 : 1;
    const sortOrder = { date: sortDir, _id: sortDir };

    // First, get all payments for the supplier to calculate running balance correctly
    const allPayments = await SupplierPayment.find({
      phoneNumber: supplier.supplier_Mobile,
      taxType
    }).sort(sortOrder);

    // Calculate running balance for all payments
    let runningBalance = 0;
    const paymentsWithBalance = allPayments.map(payment => {
      if (payment.ordersPendingAmount !== undefined && payment.ordersPendingAmount !== null) {
        runningBalance += payment.ordersPendingAmount;
      }
      if (payment.paymentAmount !== undefined && payment.paymentAmount !== null) {
        runningBalance -= payment.paymentAmount;
      }
      return {
        ...payment.toObject(),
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

    // When no date filters are applied, return only the latest 15 records (oldest→newest)
    // so the last row = most recent payment = current outstanding balance
    const noFilters = !startDate && !endDate;
    if (noFilters) {
      filteredPayments = filteredPayments.slice(-15);
    }

    // Get total count after filtering
    const totalPayments = filteredPayments.length;

    // Apply pagination (for no-filter case the slice above already limits to 15, skip=0)
    const payments = noFilters
      ? filteredPayments
      : filteredPayments.slice(skip, skip + itemsPerPage);
    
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
    if (detailsType === "withoutDetails") {
      // Use the pre-calculated balance from the complete dataset
      formattedPayments = payments.map(payment => {
        balanceAfterPayment = payment.calculatedBalance;
        const result = {
          paymentId: payment._id,
          supplierName: payment.supplierName,
          date: payment.date,
          remark: payment.remark || "",
          paymentAmount: payment.paymentAmount || 0,
          balanceAfterPayment: balanceAfterPayment < 0 ? 0 : balanceAfterPayment,
        };
        if (payment.ordersPendingAmount !== undefined && payment.ordersPendingAmount !== null) {
          result.newOrderPendingAmount = payment.ordersPendingAmount;
        }
        return result;
      });
    } else if (detailsType === "withDetails") {
      // Format payments with details of products
      formattedPayments = [];
      for (const payment of payments) {
        balanceAfterPayment = payment.calculatedBalance;
        // get product details for each payment from supplier order Id
        const products = await SupplierOrder.findOne({ orderId: payment.orderId })
        .select("products")
        .lean();

        // Format products to include only necessary fields
        if (products && products.products) {
          products.products = products.products.map(product => ({
            productId: product._id,
            name: product.productName,
            quantity: product.quantity || 1, // Default to 1 if quantity is not specified
            amount: product.amount || 0, // Default to 0 if amount is not specified
            remark: product.remark || ""
          }));
        }

        // give result with product details
        const result = {
          paymentId: payment._id,
          supplierName: payment.supplierName,
          date: payment.date,
          remark: payment.remark || "",
          paymentAmount: payment.paymentAmount || 0,
          balanceAfterPayment: balanceAfterPayment < 0 ? 0 : balanceAfterPayment,
          products: products || [],
        };
        if (payment.ordersPendingAmount !== undefined && payment.ordersPendingAmount !== null) {
          result.newOrderPendingAmount = payment.ordersPendingAmount;
        }
        formattedPayments.push(result);
      }
    }

    // If totalPendingAmount is 0, set balanceAfterPayment to 0 for all payments
    // if (totalPendingAmount === 0) {
    //   formattedPayments.forEach(payment => {
    //     payment.balanceAfterPayment = 0;
    //   });
    // }

    // calculate total pending amount for the supplier based on taxType
    let totalPendingAmount = 0;
    if (taxType === "withTax") {
      totalPendingAmount = supplier.totalWithTaxOrdersPendingAmount || 0;
    } else if (taxType === "withoutTax") {
      totalPendingAmount = supplier.totalWithoutTaxOrdersPendingAmount || 0;
    }

    res.status(200).json({
      message: "Supplier payments retrieved successfully",
      data: {
        supplierName: supplier.supplier_name,
        payments: formattedPayments,
        totalPendingAmount,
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
    console.error("Error fetching supplier payments:", error);
    res.status(500).json({
      message: "Internal server error",
      error: error.message,
      success: false,
    });
  }
};

// Get all payments of all suppliers (similar to getAllUsersPayments)
const getAllSuppliersPayments = async (req, res) => {
  try {
    const { page = 1, limit = 10, taxType, startDate, endDate, supplierName } = req.query;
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

    if (supplierName) {
      dateFilter.supplierName = { $regex: supplierName, $options: 'i' };
    }

    // Get total count of payments
    const totalPayments = await SupplierPayment.countDocuments({
      taxType,
      ...dateFilter
    });

    // all suppliers from Supplier collection
    let suppliers;
    if (supplierName) {
      suppliers = await Supplier.find({ supplier_name: { $regex: supplierName, $options: 'i' } });
    } else {
      suppliers = await Supplier.find();
    }
    // Calculate total pending amount of all suppliers based on taxType
    let totalPendingAmount = 0;
    if (taxType === "withTax") {
      totalPendingAmount = suppliers.reduce((sum, supplier) => sum + (supplier.totalWithTaxOrdersPendingAmount || 0), 0);
    }
    else if (taxType === "withoutTax") {
      totalPendingAmount = suppliers.reduce((sum, supplier) => sum + (supplier.totalWithoutTaxOrdersPendingAmount || 0), 0);
    }
    if (totalPendingAmount === 0) {
      totalPendingAmount = 0;
    }

    // Sort by date and _id for stable ordering
    const sortDir = (req.query.sortOrder === "desc" || req.query.sort === "desc") ? -1 : 1;
    const sortOrder = { date: sortDir, _id: sortDir };

    // Get paginated payments for the supplier
    const payments = await SupplierPayment.find({
      taxType,
      ...dateFilter,
      ...(supplierName ? { supplierName: { $regex: supplierName, $options: 'i' } } : {})
    })
    .sort(sortOrder)
    .skip(skip)
    .limit(itemsPerPage);

    // Calculate balanceAfterPayment up to the start of the current page
    let balanceAfterPayment = 0;
    if (skip > 0 && payments.length > 0) {
      const firstPayment = payments[0];
      // Get all payments before the first payment on this page
      const previousPayments = await SupplierPayment.find({
        taxType,
        ...dateFilter,
        ...(supplierName ? { supplierName: { $regex: supplierName, $options: 'i' } } : {}),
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
        customerName: payment.supplierName,
        date: payment.date,
        remark: payment.remark || "",
        paymentAmount: payment.paymentAmount || 0,
        balanceAfterPayment: balanceAfterPayment < 0 ? 0 : balanceAfterPayment,
      };
      if (payment.ordersPendingAmount !== undefined && payment.ordersPendingAmount !== null) {
        result.newOrderPendingAmount = payment.ordersPendingAmount;
      }
      return result;
    });

    //get all payments without skip and limit
    let allPaymentsWithoutSkipLimit;
    if (supplierName) {
      allPaymentsWithoutSkipLimit = await SupplierPayment.find({
        taxType,
        ...dateFilter,
        supplierName: { $regex: supplierName, $options: 'i' }
      });
    } else {
      allPaymentsWithoutSkipLimit = await SupplierPayment.find({
        taxType,
        ...dateFilter
      });
    }
    // get total orders amount of all suppliers from payments
    const totalOrdersAmount = allPaymentsWithoutSkipLimit.reduce((sum, payment) => sum + (payment.ordersPendingAmount || 0), 0);
    // get total payments amount of all suppliers from payments
    const totalPaymentsAmount = allPaymentsWithoutSkipLimit.reduce((sum, payment) => sum + (payment.paymentAmount || 0), 0);
    // get total payments count
    const totalPaymentsCount = allPaymentsWithoutSkipLimit.length;

    res.status(200).json({
      message: "All supplier payments retrieved successfully",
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
    console.error("Error fetching supplier payments:", error);
    res.status(500).json({
      message: "Internal server error",
      error: error.message,
      success: false,
    });
  }
};


module.exports = {
    createOrder,
    getAllOrders,
    getOrderById,
    updateOrderById,
    deleteOrderById,
    
    addSupplierOrderPayment,
    addSupplierOrderWithTaxPayment,
    addSupplierOrderWithoutTaxPayment,
    getAllSupplierPayments,
    getParticularPayment,
    updatePayment,
    deletePayment,
    getSupplierOrderIds,
    getAllSuppliersWithSpecificFields,
    
    supplierOrderSummary,
    viewSupplierOrderSummaryDetails,
    getSupplierOrderInvoice,
    deleteOrder,
    getAllSuppliersFromPayments,
    getSupplierPayments,
    getAllSuppliersPayments
};
