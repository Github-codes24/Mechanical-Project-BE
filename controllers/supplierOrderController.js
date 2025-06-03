const { default: mongoose } = require('mongoose');
const Supplier = require('../models/supplierModel');
const SupplierOrder = require('../models/supplierOrderModel');
const SupplierPayment = require('../models/supplierPaymentModel');
const generateSupplierOrderId = require('../utils/generateSupplierOrderId');

// Create a new order
const createOrder = async (req, res) => {
    try {
        const { invoiceNumber, date, supplierId, supplierName, supplierMobile, supplierEmail, supplierAddress, gstNumber, products, totalAmount, amountPaid, outstandingAmount } = req.body;
        if (!invoiceNumber || !supplierId || !supplierName) {
            return res.status(400).json({ message: 'Supplier ID, invoiceNumber and Name are required', success: false });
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
        if (products && products.length > 0) {
            products.forEach(product => {
                if (!product.productName || !product.quantity || !product.amount) {
                    return res.status(400).json({ message: 'Product name, quantity, and amount are required', success: false });
                }
                if (product.quantity <= 0) {
                    return res.status(400).json({ message: 'Quantity must be greater than zero', success: false });
                }
                if (product.amount < 0) {
                    return res.status(400).json({ message: 'Amount cannot be negative', success: false });
                }
            });
        }

        if (totalAmount) {
            if (totalAmount < 0) {
                return res.status(400).json({ message: 'Total amount cannot be negative', success: false });
            }
            const allProductsTotal = products.reduce((acc, product) => acc + (product.amount * product.quantity), 0);
            // if (totalAmount !== allProductsTotal) {
            //     return res.status(400).json({ message: 'Total amount does not match the sum of product amount', success: false });
            // }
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
            products,
            totalAmount,
            amountPaid,
            paymentInstallments,
            outstandingAmount
        });

        await order.save();
       return  res.status(201).json({ message: 'Supplier order created successfully', data: order, success: true });

    } catch (error) {
       return res.status(500).json({ message: "Internal server error", error: error.message, success: false });
    }
};

// Get all orders
const getAllOrders = async (req, res) => {
    try {
        const startDate = req.query.startDate ? new Date(req.query.startDate) : null;
        const endDate = req.query.endDate ? new Date(req.query.endDate) : null;
        const page = parseInt(req.query.page) || 1;
        const limit = parseInt(req.query.limit) || 10;
        const skip = (page - 1) * limit;
        const searchTitle = req.query.searchTitle || '';
        const sortBy = req.query.sortBy || 'createdAt';
        const sortOrder = req.query.sortOrder === 'asc' ? 1 : -1;

        // Build query
        const query = {};
        
        // Date filter
        if (startDate && endDate) {
            query.createdAt = { $gte: startDate, $lte: endDate };
        }

        // Search filter
        if (searchTitle) {
            query.$or = [
                { supplierName: { $regex: searchTitle, $options: 'i' } },
                { invoiceNumber: { $regex: searchTitle, $options: 'i' } },
                { orderId: { $regex: searchTitle, $options: 'i' } },
                { supplierMobile: { $regex: searchTitle, $options: 'i' } },
                { supplierEmail: { $regex: searchTitle, $options: 'i' } }
            ];
        }

        // Get totals
        const totalAmountPaid = await SupplierOrder.aggregate([
            { $match: query },
            { $group: { _id: null, totalAmountPaid: { $sum: "$amountPaid" } } }
        ]);

        const totalOutstandingAmount = await SupplierOrder.aggregate([
            { $match: query },
            { $group: { _id: null, totalOutstandingAmount: { $sum: "$outstandingAmount" } } }
        ]);

        const totalOrders = await SupplierOrder.countDocuments(query);
        const totalPages = Math.ceil(totalOrders / limit);

        // Get orders with pagination and sorting
        const orders = await SupplierOrder.find(query)
            .sort({ [sortBy]: sortOrder })
            .skip(skip)
            .limit(limit)
            .populate('supplierId', 'supplier_name supplier_Mobile supplier_address supplier_email gstNumber');

        return res.status(200).json({
            message: 'Supplier orders fetched successfully',
            totalAmountPaid: totalAmountPaid[0]?.totalAmountPaid || 0,
            totalOutstandingAmount: totalOutstandingAmount[0]?.totalOutstandingAmount || 0,
            data: orders,
            totalOrders,
            totalPages,
            currentPage: page,
            limit,
            isNextPage: page * limit < totalOrders,
            isPreviousPage: page > 1,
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

       return res.status(200).json({ message: 'Order fetched successfully', data: orderWithUpdatedProducts, success: true });
    } catch (error) {
       return res.status(500).json({ error: error.message, success: false });
    }
};

// Update an order by ID
const updateOrderById = async (req, res) => {
    try {
        const id = req.params.id;
        const { orderId, invoiceNumber, date, supplierId, supplierName, supplierMobile, supplierEmail, supplierAddress, gstNumber, products, totalAmount, outstandingAmount, paymentInstallments } = req.body;
        if (!mongoose.Types.ObjectId.isValid(id)) {
            return res.status(400).json({ message: 'Invalid order ID', success: false });
        }
        const order = await SupplierOrder.findById(id);
        if (!order) {
            return res.status(404).json({ message: 'Order not found', success: false });
        }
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
            const nobileRegex = /^[0-9]{10}$/;
            if (!nobileRegex.test(supplierMobile)) {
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
        if (products ) {
            products.forEach(product => {
                if (!product.productName || !product.quantity || !product.amount) {
                    return res.status(400).json({ message: 'Product name, quantity, and amount are required', success: false });
                }
                if (product.quantity <= 0) {
                    return res.status(400).json({ message: 'Quantity must be greater than zero', success: false });
                }
                if (product.amount < 0) {
                    return res.status(400).json({ message: 'Amount cannot be negative', success: false });
                }
            });
            order.products = products;
        }
        if (totalAmount) {
            if (totalAmount < 0) {
                return res.status(400).json({ message: 'Total amount cannot be negative', success: false });
            }
            const allProductsTotal = products.reduce((acc, product) => acc + (product.amount * product.quantity), 0);
            if (totalAmount !== allProductsTotal) {
                return res.status(400).json({ message: 'Total amount does not match the sum of product amount', success: false });
            }
            order.totalAmount = totalAmount;
        }
       
    
        if (paymentInstallments && paymentInstallments.length > 0) {
            paymentInstallments.forEach(installment => {
                if (!installment.amount || !installment.date) {
                    return res.status(400).json({ message: 'Installment amount and date are required', success: false });
                }
                if (installment.amount < 0) {
                    return res.status(400).json({ message: 'Installment amount cannot be negative', success: false });
                }
            });
            const totalPaid = paymentInstallments.reduce((acc, installment) => acc + installment.amount, 0);
            if (totalAmount? totalPaid > totalAmount: totalPaid > order.totalAmount) {
                return res.status(400).json({ message: 'Total paid amount cannot exceed total amount', success: false });
            }
            order.paymentInstallments=paymentInstallments;
            order.amountPaid=totalPaid;
            order.outstandingAmount=totalAmount - totalPaid;
        }

            if (outstandingAmount) {
                if (outstandingAmount < 0) {
                    return res.status(400).json({ message: 'Outstanding amount cannot be negative', success: false });
                }

                const currentTotalAmount = totalAmount || order.totalAmount;
                const sumOfAmounts = order.amountPaid + outstandingAmount;

                if (sumOfAmounts !== currentTotalAmount) {
                    return res.status(400).json({ 
                        message: `Paid amount (${order.amountPaid}) + Outstanding amount (${outstandingAmount}) must equal total amount (${currentTotalAmount})`, 
                        success: false 
                    });
                }

                order.outstandingAmount = outstandingAmount;
            }

        await order.save();
       return res.status(200).json({ message: 'Order updated successfully', data: order, success: true });
    } catch (error) {
       return res.status(400).json({ error: error.message, success: false });
    }
};

// Delete an order by ID
const deleteOrderById = async (req, res) => {
    try {
        const id = req.params.id;
        if (!mongoose.Types.ObjectId.isValid(id)) {
            return res.status(400).json({ message: 'Invalid order ID', success: false });
        }
        const order = await SupplierOrder.findByIdAndDelete(id);
        if (!order) {
            return res.status(404).json({ message: 'Order not found', success: false });
        }
        return res.status(200).json({ message: 'Order deleted successfully', success: true });
    } catch (error) {
       return res.status(500).json({ error: error.message, success: false });
    }
};

// Add Supplier Order Payment
const addSupplierOrderPayment = async (req, res) => {
  try {
    const {
      orderId,
      customerName,
      phoneNumber,
      address,
      paymentAmount,
      paymentMode,
      remark,
      invoiceNumber
    } = req.body;

    // Validate required fields
    if (!orderId || !customerName || !phoneNumber || !paymentAmount || !paymentMode || !invoiceNumber) {
      return res.status(400).json({
        message: "Missing required fields: orderId, customerName, phoneNumber, paymentAmount, paymentMode, and invoiceNumber",
        success: false,
      });
    }

    // Validate MongoDB ObjectId for orderId
    if (!mongoose.Types.ObjectId.isValid(orderId)) {
      return res.status(400).json({
        message: "Invalid orderId",
        success: false,
      });
    }

    // Find the order
    const order = await SupplierOrder.findById(orderId);
    if (!order) {
      return res.status(404).json({
        message: "Order not found",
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

    // Check if payment amount exceeds outstanding amount
    if (paymentAmount > order.outstandingAmount) {
      return res.status(400).json({
        message: `Payment amount exceeds outstanding amount of ${order.outstandingAmount}`,
        success: false,
      });
    }

    // Create new payment
    const payment = new SupplierPayment({
      orderId,
      customerName,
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

    // Update order totals
    order.amountPaid = (order.amountPaid || 0) + paymentAmount;
    order.outstandingAmount = order.totalAmount - order.amountPaid;
    order.paymentInstallments.push({
      amount: paymentAmount,
      mode: paymentMode,
      remark: remark || "",
      date: new Date(),
      paymentId: payment._id
    });

    await order.save();

    res.status(201).json({
      message: "Payment added successfully",
      payment,
      order,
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
    const { searchCustomerName } = req.query;

    // Build query
    const query = {};
    if (searchCustomerName) {
      query.customerName = { $regex: searchCustomerName, $options: 'i' };
    }

    // Get total count
    const totalPayments = await SupplierPayment.countDocuments(query);

    // Get paginated payments with order details
    const payments = await SupplierPayment.find(query)
      .sort({ date: -1 })
      .skip(skip)
      .limit(limit)
      .populate('orderId', 'invoiceNumber totalAmount amountPaid outstandingAmount');

    // Format response
    const formattedPayments = payments.map(payment => ({
      paymentId: payment._id,
      orderId: payment.orderId._id,
      invoiceNumber: payment.invoiceNumber,
      customerName: payment.customerName,
      phoneNumber: payment.phoneNumber,
      address: payment.address,
      paymentAmount: payment.paymentAmount,
      paymentMode: payment.paymentMode,
      remark: payment.remark,
      date: payment.date,
      orderDetails: {
        totalAmount: payment.orderId.totalAmount,
        amountPaid: payment.orderId.amountPaid,
        outstandingAmount: payment.orderId.outstandingAmount
      }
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

    const payment = await SupplierPayment.findById(paymentId)
      .populate('orderId', 'invoiceNumber totalAmount amountPaid outstandingAmount');

    if (!payment) {
      return res.status(404).json({
        message: "Payment not found",
        success: false,
      });
    }

    res.status(200).json({
      message: "Payment retrieved successfully",
      payment,
      orderDetails: {
        orderId: payment.orderId._id,
        invoiceNumber: payment.orderId.invoiceNumber,
        totalAmount: payment.orderId.totalAmount,
        amountPaid: payment.orderId.amountPaid,
        outstandingAmount: payment.orderId.outstandingAmount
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
      customerName,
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

    const order = await SupplierOrder.findById(payment.orderId);
    if (!order) {
      return res.status(404).json({
        message: "Associated order not found",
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
      
      // Update order totals
      order.amountPaid = (order.amountPaid || 0) + amountDifference;
      order.outstandingAmount = order.totalAmount - order.amountPaid;
      
      // Update payment amount
      payment.paymentAmount = paymentAmount;

      await order.save();
    }

    // Update other payment fields
    if (customerName) payment.customerName = customerName;
    if (phoneNumber) payment.phoneNumber = phoneNumber;
    if (address) payment.address = address;
    if (paymentMode) payment.paymentMode = paymentMode;
    if (remark) payment.remark = remark;
    if (invoiceNumber) payment.invoiceNumber = invoiceNumber;

    await payment.save();

    res.status(200).json({
      message: "Payment updated successfully",
      payment,
      order,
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

    const order = await SupplierOrder.findById(payment.orderId);
    if (!order) {
      return res.status(404).json({
        message: "Associated order not found",
        success: false,
      });
    }

    // Update order totals
    order.amountPaid = (order.amountPaid || 0) - payment.paymentAmount;
    order.outstandingAmount = order.totalAmount - order.amountPaid;

    // Remove payment reference from order's paymentInstallments
    order.paymentInstallments = order.paymentInstallments.filter(
      installment => installment.paymentId?.toString() !== paymentId
    );

    // Delete the payment
    await SupplierPayment.findByIdAndDelete(paymentId);
    await order.save();

    res.status(200).json({
      message: "Payment deleted successfully",
      order,
      success: true,
    });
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
        const suppliers = await Supplier.find({}, { _id: 1, supplier_name: 1, supplier_address: 1, supplier_Mobile: 1 });
        return res.status(200).json({ success: true, message: "Suppliers list fetched successfully", data: suppliers });
    } catch (error) {
        res.status(500).json({ message: 'Server error', error: error.message, success: false });
    }
};

module.exports = {
    createOrder,
    getAllOrders,
    getOrderById,
    updateOrderById,
    deleteOrderById,
    
    addSupplierOrderPayment,
    getAllSupplierPayments,
    getParticularPayment,
    updatePayment,
    deletePayment,
    getSupplierOrderIds,
    getAllSuppliersWithSpecificFields
};
