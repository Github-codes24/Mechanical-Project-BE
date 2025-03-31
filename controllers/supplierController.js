const { default: mongoose } = require("mongoose");
const Supplier = require("../models/supplierModel.js");

 
// Get all suppliers
const getAllSuppliers = async (req, res, next) => {
  try {
    const suppliers = await Supplier.find().sort({ createdAt: -1 });
    res
      .status(200)
      .json({ success: true, count: suppliers.length, data: suppliers });
  } catch (error) {
    return res.status(500).json({
      message:'internal server error',
      success:false,
      error:error.message
    })
  }
};
 
// Get supplier by ID
 const getSupplierById = async (req, res, next) => {
  try {

    const { id } = req.params;

    if(!id){
      return res.status(400).json({ success: false, message: "Supplier id required" });
    }

    if(!mongoose.Types.ObjectId.isValid(id)){
      return res.status(400).json({ success: false, message: "Invalid Supplier id" });
    }

    const supplier = await Supplier.findById(id);

 
    if (!supplier) {
      return res
        .status(404)
        .json({ success: false, message: "Supplier not found" });
    }
    const totalTaxAmount = supplier.products.reduce((sum, product) => {
      return sum + (product.amount * product.tax) / 100;
  }, 0);

  const totalTax = (totalTaxAmount / supplier.totalAmount) * 100;
    const updatedSupplier = {...supplier._doc, totalTax:totalTax.toFixed(2)};
    res.status(200).json({
      success: true,
      data: updatedSupplier,
    });
  } catch (error) {
    return res.status(500).json({
      message:'internal server error',
      success:false,
      error:error.message
    })
  }
};
 
 
// Create new supplier with order
 const createSupplier = async (req, res, next) => {
  try {
    const {
      name,
      email,
      mobile,
      products, 
      amountPaid,
    } = req.body;
 
    // Validate required fields
    if (!name || !products || !Array.isArray(products) || products.length === 0 || !amountPaid) {
      return res.status(400).json({
        success: false,
        message: "Please provide All fields  and at least one product with details",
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

    const formattedAmountPaid = Array.isArray(amountPaid)
  ? amountPaid.map(entry => (typeof entry === "number" ? { amount: entry } : entry))
  : [{ amount: Number(amountPaid) || 0 }];

const totalPaid = formattedAmountPaid.reduce((sum, pay) => sum + (pay.amount || 0), 0);
 
const totalAmount = products.reduce((sum, product) => sum + product.amount, 0);
 
    // Create new supplier
    const supplier = new Supplier({
      name,
      email,
      mobile,
      products,
      totalAmount, // Will be calculated in the pre-save hook
      amountPaid: formattedAmountPaid,  // Now always an array of objects
  pendingAmount: totalAmount - totalPaid,
    });
    
 
    // Save supplier to get ID
    const savedSupplier = await supplier.save();
 
     
    await savedSupplier.save();
 
    res.status(201).json({
      success: true,
      data: {
        supplier: savedSupplier,
      },
    });
  } catch (error) {
    return res.status(500).json({
      message:'internal server error',
      success:false,
      error:error.message
    })
  }
};

// Update supplier
const updateSupplier = async (req, res, next) => {
  try {
    const { id } = req.params;
    const { name, products, amountPaid,  } = req.body;
 
    // Find the supplier by ID
    const supplier = await Supplier.findById(id);
 
    if (!supplier) {
      return res
        .status(404)
        .json({ success: false, message: "Supplier not found" });
    }
 
    // Update supplier fields if provided
    if (name) supplier.name = name;
    if (amountPaid) {
      const formattedAmountPaid = Array.isArray(amountPaid)
      ? amountPaid.map(entry => (typeof entry === "number" ? { amount: entry } : entry))
      : [{ amount: Number(amountPaid) || 0 }];
      
      const totalPaidBefore = supplier.amountPaid.reduce((sum, pay) => sum + (pay.amount || 0), 0);

      if((totalPaidBefore+amountPaid)>supplier.totalAmount){
        return res.status(400).json({
          message:'amount is greater than total amount',
          success:false,
        })
      }

      supplier.amountPaid = [...supplier.amountPaid, ...formattedAmountPaid];
      const totalPaid = supplier.amountPaid.reduce((sum, pay) => sum + (pay.amount || 0), 0);
      supplier.pendingAmount = supplier.totalAmount - totalPaid;
      supplier.totalAmount=totalPaid
    }
    
    // Update products if provided
    if (products && Array.isArray(products)) {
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
 
      // Update or add products
     supplier.products = products
    }
 
    // Save the updated supplier
    const updatedSupplier = await supplier.save();
 
    res.status(200).json({
      success: true,
      message:'supplier update successsfull',
      data: {
        supplier: updatedSupplier,
      },
    });
  } catch (error) {
    return res.status(500).json({
      message:'internal server error',
      success:false,
      error:error.message
    })
  }
};
 
 
// Delete supplier
const deleteSupplier = async (req, res, next) => {
  try {
    const { id } = req.params;
 
    // Find the supplier by ID
    const supplier = await Supplier.findById(id);
 
    if (!supplier) {
      return res
        .status(404)
        .json({ success: false, message: "Supplier not found" });
    }
 
    // Delete the supplier
    await Supplier.deleteOne({ _id: id });
 
    res.status(200).json({
      success: true,
      message: "Supplier deleted successfully",
    });
  } catch (error) {
    return res.status(500).json({
      message:'internal server error',
      success:false,
      error:error.message
    })
  }
};
 
 
 
// Get supplier list with pagination and sorting
const getSupplierList = async (req, res, next) => {
  try {
    const page = parseInt(req.query.page, 10) || 1;
    const limit = parseInt(req.query.limit, 10) || 10;
    const skip = (page - 1) * limit;
    let sortBy = req.query.sortBy || "createdAt";
    const sortOrder = parseInt(req.query.sortOrder, 10) || 1;  
    const search = req.query.search || "";
    const dateFilter = req.query.dateFilter || "";

    // Build query
    let query = {};

    // Add search functionality
    if (search) {
      query = {
        $or: [
          { name: { $regex: search, $options: "i" } },
          { email: { $regex: search, $options: "i" } },
          { mobile: { $regex: search, $options: "i" } },
        ],
      };
    }

    // Fix sorting for nested fields
    if (sortBy === "orderItem") sortBy = "products.0.product";
    if (sortBy === "quantity") sortBy = "products.0.quantity";

    // Add date filter
    if (dateFilter === "last15Days") {
      const date = new Date();
      date.setDate(date.getDate() - 15);
      query.createdAt = { $gte: date };
    } else if (dateFilter === "last30Days") {
      const date = new Date();
      date.setDate(date.getDate() - 30);
      query.createdAt = { $gte: date };
    }

    // Get total count
    const total = await Supplier.countDocuments(query);

    // Get suppliers with correct sorting
    const suppliers = await Supplier.find(query)
      .sort({ [sortBy]: sortOrder }) // Fixed sorting
      .skip(skip)
      .limit(limit);

    // Format response data
    const data = suppliers.map((supplier) => ({
      id: supplier._id,
      name: supplier.name,
      email: supplier.email,
      mobile: supplier.mobile,
      totalAmount: supplier.totalAmount || 0,
      amountPaid: supplier.amountPaid || [],
      pendingAmount: supplier.pendingAmount || 0,
      products: supplier.products || [],
      createdAt: supplier.createdAt,
    }));

   
const totalPaidAmount = suppliers.reduce((sum, supplier) => {
  const supplierTotal = supplier.amountPaid.reduce((a, b) => {
     
    return Number(a) + Number(b.amount || 0);
  }, 0);
   
  return sum + supplierTotal;
}, 0);

 
 
    const totalPendingAmount = suppliers.reduce((sum, supplier) => {
      return sum + supplier.pendingAmount;
    }, 0);

   return res.status(200).json({
      success: true,
      message:'suppliers data fetched successfully',
      data,
      totalPaidAmount,
      totalPendingAmount,
      countDocuments: total,
      pages: Math.ceil(total / limit),
      currentPage: page,
      hasNextPage: page < Math.ceil(total / limit),
      hasPrevPage: page > 1,
    });
  } catch (error) {
    return res.status(500).json({
      message:'internal server error',
      success:false,
      error:error.message
    })
  }
};


module.exports ={createSupplier,getAllSuppliers,getSupplierById,updateSupplier,deleteSupplier,getSupplierList}