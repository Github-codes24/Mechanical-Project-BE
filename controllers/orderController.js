const Product = require("../models/productModel");
const Order = require("../models/orderModel");
 
const { default: mongoose } = require("mongoose");
const User = require("../models/userModel");
const dummyOrder = require("../models/dummyOrder");
 
 
const createOrder = async (req, res) => {
  try {
    const { userId, products, deliveryDetails } = req.body;
  
 
    // Validate required fields
    if (
      !userId ||
      !products ||
      !Array.isArray(products) ||
      products.length === 0
    ) {
      return res.status(400).json({
        message: "Missing or invalid required fields",
        success: false,
      });
    }
 
    // Validate MongoDB ObjectId for userId
    if (!mongoose.Types.ObjectId.isValid(userId)) {
      return res
        .status(400)
        .json({ message: "Invalid userId", success: false });
    }
 
    // Check if the user exists
    const userExists = await User.findById(userId);
    if (!userExists) {
      return res
        .status(404)
        .json({ message: "User not found", success: false });
    }
 
    // Fetch delivery details from user if not provided
    let finalDeliveryDetails = deliveryDetails;
 
    if (!deliveryDetails) {
      finalDeliveryDetails = {
        name: userExists.fullName,
        phone: userExists.phone,
        address: userExists.address,
        email: userExists.email,
      };
    }else{
          if(!deliveryDetails.name)  finalDeliveryDetails.name=userExists.fullName
          if(!deliveryDetails.address)  finalDeliveryDetails.address=userExists.address
          if(!deliveryDetails.phone)  finalDeliveryDetails.phone=userExists.phone
          if(!deliveryDetails.email)  finalDeliveryDetails.email=userExists.email
    }
 
    // Calculate total amount
    let totalAmount = 0;
    const items = [];
 
    for (const product of products) {
      const { productId, quantity } = product;
 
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
 
      // Calculate total price for the product
      const productTotal = productDetails.price * quantity;
      totalAmount += productTotal;
 
      // Add product details to the items array
      items.push({
        productId,
        name: productDetails.name,
        price: productDetails.price,
        quantity,
        total: productTotal,
      });
    }
 
    // Generate a unique dummyOrderId
    
    // Calculate delivery charge from each product's delivery charge
    let deliveryCharge = 0;
    for (const product of products) {
      const productDetails = await Product.findById(product.productId);
      if (productDetails && productDetails.deliveryCharge) {
        deliveryCharge += productDetails.deliveryCharge * product.quantity;
      }
    }
 
    const totalPayableAmout = totalAmount + deliveryCharge;
 
    // Create a dummy order
    const dummyOrderData = {
      userId,
      products: items,
      deliveryDetails: finalDeliveryDetails,
      totalProductsAmount: totalAmount,
      deliveryCharge,
      totalPayableAmout,
    };
    const newDummyOrder = new dummyOrder(dummyOrderData);
 
    // Save the order to the database
    const savedDummyOrder = await newDummyOrder.save();
 
    res.status(201).json({
      message: "Dummy order created successfully",
      dummyOrder: savedDummyOrder,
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
const confirmOrder = async (req, res) => {
  try {
  
    const {dummyOrderId}=req.body

    if(!dummyOrderId){
      return res.status(400).json({
        message:'dummyOrderId is required',
        success:false
      })
    }

    if (!mongoose.Types.ObjectId.isValid(dummyOrderId)) {
      return res.status(400).json({
        message: "Invalid dummyOrderId",
        success: false,
      });
    }

    const newdummyOrder = await dummyOrder.findById(dummyOrderId)

    if(!newdummyOrder){
      return res.status(400).json({
        message:'dummyOrder not found',
        success:false
      })
    }
   const conuntOrder = await Order.countDocuments()
    const newOrder = new Order({
      userId: newdummyOrder.userId,
      orderId:`ORD-MH${conuntOrder+1}`,
      products: newdummyOrder.products,
      deliveryDetails: newdummyOrder.deliveryDetails,
      totalProductsAmount: newdummyOrder.totalProductsAmount,
      deliveryCharge: newdummyOrder.deliveryCharge,
      totalAmount: newdummyOrder.totalPayableAmout,
      status: "Pending", // Set the initial status of the order
    });

    // Save the new order to the database
    const savedOrder = await newOrder.save();

    // Delete the dummy order after confirmation
    await newdummyOrder.deleteOne();

    res.status(201).json({
      message: "Order confirmed successfully",
      order: savedOrder,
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
 
const orderHistory = async (req, res) => {
  try {
    const { userId } = req.params;
 
    // Validate MongoDB ObjectId for userId
    if (!mongoose.Types.ObjectId.isValid(userId)) {
      return res.status(400).json({
        message: "Invalid userId",
        success: false,
      });
    }
 
    // Check if the user exists
    const userExists = await User.findById(userId);
    if (!userExists) {
      return res.status(404).json({
        message: "User not found",
        success: false,
      });
    }
 
    // Fetch all orders for the user
    const orders = await Order.find({ userId });
 
    res.status(200).json({
      message: "Order history retrieved successfully",
      orders,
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
    const totalPendingAmount = pendingPayments.reduce(
      (sum, order) => sum + order.pendingAmount,
      0
    );
 
    // Return the pending payments and the total sum
    res.status(200).json({
      message: `Pending payments retrieved successfully for the user in the last ${days} days`,
      totalPendingAmount,
      pendingPayments,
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
    const { userId, products, deliveryDetails, paidAmount:pA } = req.body;
    const deliveryCharge =100
    const paidAmount = Number(pA)
    
 
    // Validate required fields
    if (!userId || !products || !Array.isArray(products) || products.length === 0||!paidAmount) {
      return res.status(400).json({
        message: "Missing or invalid required fields",
        success: false,
      });
    }
 
    // Validate MongoDB ObjectId for userId
    if (!mongoose.Types.ObjectId.isValid(userId)) {
      return res.status(400).json({
        message: "Invalid userId",
        success: false,
      });
    }
 
    // Check if the user exists
    const userExists = await User.findById(userId);
    if (!userExists) {
      return res.status(404).json({
        message: "User not found",
        success: false,
      });
    }
 
    // Fetch delivery details from user if not provided
    let finalDeliveryDetails = deliveryDetails;
 
    if (!deliveryDetails) {
      finalDeliveryDetails = {
        name: userExists.fullName,
        phone: userExists.phone,
        address: userExists.address,
        email: userExists.email,
      };
    }else{
          if(!deliveryDetails.name)  finalDeliveryDetails.name=userExists.fullName
          if(!deliveryDetails.address)  finalDeliveryDetails.address=userExists.address
          if(!deliveryDetails.phone)  finalDeliveryDetails.phone=userExists.phone
          if(!deliveryDetails.email)  finalDeliveryDetails.email=userExists.email
    }
 
    // Calculate total amount
    let totalAmount = 0;
    const items = [];
 
    for (const product of products) {
      const { productId, quantity } = product;
 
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
 
      // Calculate total price for the product
      const productTotal = productDetails.price * quantity;
      totalAmount += productTotal;
 
      // Add product details to the items array
      items.push({
        productId,
        name: productDetails.name,
        price: productDetails.price,
        quantity,
        total: productTotal,
      });
    }
 
    // Calculate total payable amount
    const totalPayableAmount = totalAmount + deliveryCharge;
 
    // Create a new order
    const newOrder = new Order({
      orderId:123,
      userId,
      products,
      deliveryDetails:finalDeliveryDetails,
      status: "Pending", // Default status
      totalProductsAmount:totalAmount,
      totalAmount:totalPayableAmount,
      paidAmount,
      pendingAmount:totalPayableAmount-paidAmount,
      deliveryCharge,
      invoiceNo:"677864230",
    });
    newOrder.payments.push({
      amount:paidAmount
    })
 
    // Save the order to the database
    const savedOrder = await newOrder.save();
 
    res.status(201).json({
      message: "Order added successfully",
      order: savedOrder,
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
 
 
const editOrder = async (req, res) => {
  try {
    const { orderId, products, deliveryDetails, status, paidAmount:pA } = req.body;
    const deliveryCharge = 100;
 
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
 
    // Update the order fields
    // Update products if provided
    if (products && Array.isArray(products) && products.length > 0) {
      let totalAmount = 0;
      const items = [];
 
      for (const product of products) {
        const { productId, quantity } = product;
 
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
 
        // Calculate total price for the product
        const productTotal = productDetails.price * quantity;
        totalAmount += productTotal;
 
        // Add product details to the items array
        items.push({
          productId,
          name: productDetails.name,
          price: productDetails.price,
          quantity,
          total: productTotal,
        });
      }
 
      // Update products and total amount
      order.products = items;
      order.totalProductsAmount = totalAmount;
      order.totalAmount = totalAmount+deliveryCharge;
      order.pendingAmount = order.totalAmount;
    }
    // Update delivery details if provided
    if (deliveryDetails) {
      order.deliveryDetails = {
        ...order.deliveryDetails,
        ...deliveryDetails,
      };
    }
    // Update status if provided
    if (status) {
      order.status = status;
    }
    // Update paid amount if provided
    if (pA) {
      const paidAmount = Number(pA);
      order.paidAmount += paidAmount;
      order.pendingAmount = order.totalAmount - order.paidAmount;
      order.payments.push({
        amount:paidAmount
      })
    }
 
    // Save the updated order
    const updatedOrder = await order.save();
 
    res.status(200).json({
      message: "Order updated successfully",
      order: updatedOrder,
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

const getAllOrders = async (req, res) => {
  try {
    // Pagination parameters with defaults
    const page = parseInt(req.query.page) || 1;
    const limit = parseInt(req.query.limit) || 10;
    const skip = (page - 1) * limit;
    const searchTitle = req.query.searchTitle || '';

    // Search query
    const matchStage = {};
    if (searchTitle) {
      matchStage.$or = [
        { "deliveryDetails.name": { $regex: searchTitle, $options: "i" } },
        { "deliveryDetails.email": { $regex: searchTitle, $options: "i" } },
        { "deliveryDetails.phone": { $regex: searchTitle, $options: "i" } },
      ];
    }

    // Count total orders (before pagination)
    const totalOrders = await Order.countDocuments(matchStage);

    // Aggregation pipeline
    const query = [
      { $match: matchStage },
      {
        $lookup: {
          from: "users",
          localField: "userId",
          foreignField: "_id",
          as: "userDetails",
        },
      },
      {
        $addFields: {
          isBlock: {
            $cond: {
              if: { $gt: [{ $size: "$userDetails" }, 0] },
              then: { $arrayElemAt: ["$userDetails.isBlock", 0] },
              else: false, // Default to false if user not found
            },
          },
        },
      },
      {
        $project: {
          userDetails: 0, // Remove userDetails array
        },
      },
      { $sort: { createdAt: -1 } },
      { $skip: skip },
      { $limit: limit },
    ];

    // Execute aggregation
    const orders = await Order.aggregate(query);

    res.status(200).json({
      message: "Orders retrieved successfully",
      success: true,
      orders,
      pagination: {
        totalOrders,
        totalPages: Math.ceil(totalOrders / limit),
        currentPage: page,
        limit,
      },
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
    const { startDate, endDate, page = 1, limit = 10 } = req.query;
    const skip = (parseInt(page) - 1) * parseInt(limit);
    
    // Build date filter
    let dateFilter = {};
    if (startDate || endDate) {
      dateFilter.createdAt = {};
      if (startDate) {
        dateFilter.createdAt.$gte = new Date(startDate);
      }
      if (endDate) {
        const endDateTime = new Date(endDate);
        endDateTime.setHours(23, 59, 59, 999);
        dateFilter.createdAt.$lte = endDateTime;
      }
    }

    // Get total orders count
    const totalOrders = await Order.countDocuments(dateFilter);

    // Get total amount received
    const totalAmountReceived = await Order.aggregate([
      { $match: dateFilter },
      { $group: { _id: null, total: { $sum: "$paidAmount" } } }
    ]);

    // Get total tax invoice amount
    const totalTaxInvoiceAmount = await Order.aggregate([
      { $match: dateFilter },
      { $group: { _id: null, total: { $sum: "$totalAmount" } } }
    ]);

    // Get total delivery memo amount
    const totalDeliveryMemoAmount = await Order.aggregate([
      { $match: dateFilter },
      { $group: { _id: null, total: { $sum: "$deliveryCharge" } } }
    ]);

    // Get total pending amount
    const totalPendingAmount = await Order.aggregate([
      { $match: dateFilter },
      { $group: { _id: null, total: { $sum: "$pendingAmount" } } }
    ]);

    // Get paginated orders
    const orders = await Order.find(dateFilter)
      .sort({ createdAt: -1 })
      .skip(skip)
      .limit(parseInt(limit))

    res.status(200).json({
      message: "Order summary retrieved successfully",
      success: true,
      summary: {
        totalOrdersProcessed: totalOrders,
        totalAmountReceived: totalAmountReceived[0]?.total || 0,
        totalTaxInvoiceAmount: totalTaxInvoiceAmount[0]?.total || 0,
        totalDeliveryMemoAmount: totalDeliveryMemoAmount[0]?.total || 0,
        totalPendingAmount: totalPendingAmount[0]?.total || 0,
        dateRange: {
          startDate: startDate || null,
          endDate: endDate || null
        }
      },
      orders,
      pagination: {
        totalOrders,
        totalPages: Math.ceil(totalOrders / parseInt(limit)),
        currentPage: parseInt(page),
        limit: parseInt(limit)
      }
    });
  } catch (error) {
    res.status(500).json({
      message: "Internal server error",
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
  orderSummary,
};