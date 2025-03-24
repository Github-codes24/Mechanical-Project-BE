 
import Order from "../model/order.model.js";
import Supplier from "../model/supplier.model.js";
import generateInvoiceNumber from "../utils/generateInvoiceNumber.js";
 
// Get all suppliers
export const getAllSuppliers = async (req, res, next) => {
  try {
    const suppliers = await Supplier.find().sort({ createdAt: -1 });
    res
      .status(200)
      .json({ success: true, count: suppliers.length, data: suppliers });
  } catch (error) {
    next(error);
  }
};
 
// Get supplier by ID
export const getSupplierById = async (req, res, next) => {
  try {
    const supplier = await Supplier.findById(req.params.id);
 
    if (!supplier) {
      return res
        .status(404)
        .json({ success: false, message: "Supplier not found" });
    }
 
    // Fetch related orders if needed
    const orders = await Order.find({ supplierId: req.params.id });
 
    res.status(200).json({
      success: true,
      data: {
        supplier,
        orders, 
      },
    });
  } catch (error) {
    next(error);
  }
};
 
 
// Create new supplier with order
export const createSupplier = async (req, res, next) => {
  try {
    const {
      name,
      email,
      mobile,
      products, // Array of products with details
      shippingFee,
      amountPaid,
    } = req.body;
 
    // Validate required fields
    if (!name || !products || !Array.isArray(products) || products.length === 0) {
      return res.status(400).json({
        success: false,
        message: "Please provide name and at least one product with details",
      });
    }
 
    // Validate each product in the products array
    for (const product of products) {
      if (
        !product.product ||
        !product.quantity ||
        !product.tax ||
        !product.amount
      ) {
        return res.status(400).json({
          success: false,
          message:
            "Each product must have a productId, quantity, tax, and amount",
        });
      }
    }
 
    // Create new supplier
    const supplier = new Supplier({
      name,
      email,
      mobile,
      products,
      totalAmount: 0, // Will be calculated in the pre-save hook
      amountPaid: amountPaid || 0,
    });
 
    // Save supplier to get ID
    const savedSupplier = await supplier.save();
 
    // Calculate total amount (handled by the pre-save hook in the Supplier model)
    // The pre-save hook will automatically calculate the totalAmount based on products
 
    // Create new order
    const order = new Order({
      supplier: savedSupplier._id,
      products: savedSupplier.products, // Use the products from the supplier
      shippingFee: shippingFee || 0,
      totalAmount: savedSupplier.totalAmount, // Use the calculated totalAmount
      amountPaid: amountPaid || 0,
      outstandingAmount: savedSupplier.totalAmount - (amountPaid || 0),
    });
 
    // Save the order
    const savedOrder = await order.save();
 
    // Add order to supplier
    savedSupplier.orders.push(savedOrder._id);
    await savedSupplier.save();
 
    res.status(201).json({
      success: true,
      data: {
        supplier: savedSupplier,
        order: savedOrder,
      },
    });
  } catch (error) {
    next(error);
  }
};