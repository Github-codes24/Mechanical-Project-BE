const { default: mongoose } = require("mongoose");
const Cart = require("../../models/cartModel"); // Import the Cart model
const Product = require("../../models/productModel"); // Import the Product model (if needed)
const User = require("../../models/userModel"); // Import the Product model (if needed)
const { ServerDescription } = require("mongodb");
const { resolveProductPrice, formatIndianCurrency, formatTwoDecimalString, buildUserProductPriceFields, computeCustomerOldPrice } = require("../../utils/productPricingHelper");

// Helper to resolve user from string, phone, or ObjectId
const resolveCartUser = async (rawUserId) => {
  if (!rawUserId) return null;
  const clean = String(rawUserId).trim();
  let user = null;
  if (mongoose.Types.ObjectId.isValid(clean)) {
    user = await User.findById(clean);
  }
  if (!user) {
    user = await User.findOne({ userId: clean });
  }
  if (!user) {
    user = await User.findOne({ phone: clean });
  }
  return user;
};

const addProduct = async (req, res) => {
  try {
    const { userId, productId, quantity } = req.body;

    // Validate input
    if (!userId || !productId || !quantity || quantity < 1) {
      return res.status(400).json({ message: "Invalid input", success: false });
    }

    // Validate productId
    if (!mongoose.Types.ObjectId.isValid(productId)) {
      return res
        .status(400)
        .json({ message: "Invalid productId", success: false });
    }

    // Check if the user exists
    const userExists = await resolveCartUser(userId);
    if (!userExists) {
      return res
        .status(404)
        .json({ message: "User not found", success: false });
    }
    const userObjectId = userExists._id;

    // Check if the product exists
    const product = await Product.findById(productId);
    if (!product) {
      return res
        .status(404)
        .json({ message: "Product not found", success: false });
    }

    if (product.isVisible === false) {
      return res
        .status(400)
        .json({ message: "Product is currently unavailable", success: false });
    }

    const availableStock = Number(product.stock ?? 0);
    if (availableStock <= 0) {
      return res
        .status(400)
        .json({ message: `'${product.name}' is currently out of stock`, success: false });
    }

    // Find the user's cart
    let cart = await Cart.findOne({ userId: userObjectId });

    const existingCartQty = cart
      ? (cart.items.find((item) => item.productId.toString() === productId)?.quantity || 0)
      : 0;
    const requestedTotalQty = existingCartQty + Number(quantity);
    if (requestedTotalQty > availableStock) {
      return res.status(400).json({
        message: `Only ${availableStock} units of '${product.name}' available in stock`,
        availableStock,
        success: false,
      });
    }

    if (!cart) {
      // If no cart exists, create a new one
      cart = new Cart({
        userId: userObjectId,
        items: [{ productId, quantity }],
        totalItems: 1,
      });
    } else {
      // Check if the product already exists in the cart
      const productIndex = cart.items.findIndex(
        (item) => item.productId.toString() === productId
      );
 
      if (productIndex > -1) {
        // If product exists, update the quantity
        cart.items[productIndex].quantity += quantity;
      } else {
        // If product does not exist, add it to the cart
        cart.items.push({ productId, quantity });
        cart.totalItems += 1;
      }
    }
 
    
 
    // Save the cart
    await cart.save();
 
    res.status(200).json({
      message: "Product added to cart successfully",
      cart,
      success: true,
    });
  } catch (error) {
    res
      .status(500)
      .json({ message: "Internal server error", error, success: false });
  }
};
 
const getCart = async (req, res) => {
  try {
    const rawUserId = (req.params.userId || req.query.userId || req.query.customerId || req.user?.id || "").toString().trim();

    if (!rawUserId) {
      return res.status(400).json({ message: "userId is required", success: false });
    }

    const userExists = await resolveCartUser(rawUserId);
    const userObjectId = userExists ? userExists._id : (mongoose.Types.ObjectId.isValid(rawUserId) ? new mongoose.Types.ObjectId(rawUserId) : null);
    if (!userObjectId) {
      return res.status(404).json({ message: "User not found", success: false });
    }

    const customerType = (userExists && userExists.customerType && String(userExists.customerType).trim()) || "retailer";

    // Find the user's cart
    const cart = await Cart.aggregate([
      { $match: { userId: userObjectId } },
      {
        $lookup: {
          from: "products",
          localField: "items.productId",
          foreignField: "_id",
          as: "productDetails"
        }
      },
      {
        $addFields: {
          productDetails: {
            $map: {
              input: "$productDetails",
              as: "product",
              in: {
                _id: "$$product._id",
                name: "$$product.name",
                price: "$$product.price",
                totalAmountWithTax: "$$product.totalAmountWithTax",
                totalAmountWithOutTax: "$$product.totalAmountWithOutTax",
                wholesalerTaxInvoicePrice: "$$product.wholesalerTaxInvoicePrice",
                wholesalerTaxInvoiceDiscount: "$$product.wholesalerTaxInvoiceDiscount",
                wholesalerTaxInvoiceAmount: "$$product.wholesalerTaxInvoiceAmount",
                wholesalerDeliveryNotePrice: "$$product.wholesalerDeliveryNotePrice",
                wholesalerDeliveryNoteDiscount: "$$product.wholesalerDeliveryNoteDiscount",
                wholesalerDeliveryNoteAmount: "$$product.wholesalerDeliveryNoteAmount",
                retailerTaxInvoicePrice: "$$product.retailerTaxInvoicePrice",
                retailerTaxInvoiceDiscount: "$$product.retailerTaxInvoiceDiscount",
                retailerTaxInvoiceAmount: "$$product.retailerTaxInvoiceAmount",
                retailerDeliveryNotePrice: "$$product.retailerDeliveryNotePrice",
                retailerDeliveryNoteDiscount: "$$product.retailerDeliveryNoteDiscount",
                retailerDeliveryNoteAmount: "$$product.retailerDeliveryNoteAmount",
                tax: "$$product.tax",
                discount: "$$product.discount",
                description: "$$product.description",
                model: "$$product.model",
                points: "$$product.points",
                image: "$$product.image",
                averageRating: "$$product.averageRating",
                reviewCount: "$$product.reviewCount",
                deliveryCharge: "$$product.deliveryCharge",
                stock: "$$product.stock",
                unitPerBox: "$$product.unitPerBox",
                isVisible: "$$product.isVisible",
                isAvailable: { $ne: ["$$product.isVisible", false] },
                quantity: {
                  $arrayElemAt: [
                    "$items.quantity",
                    { $indexOfArray: ["$items.productId", "$$product._id"] }
                  ]
                }
              }
            }
          }
        }
      },
      {
        $project: {
          userId: 1,
          totalItems: 1,
          productDetails: 1
        }
      }
    ]);

    if (!cart || cart.length === 0) {
      return res.status(200).json({
        message: "Cart is empty",
        cart: [],
        success: true,
      });
    }

    // Dynamically resolve product prices and calculate total according to customerType
    let recalculatedTotalPrice = 0;
    let unavailableCount = 0;
    let availableCount = 0;
    cart[0].productDetails = (cart[0].productDetails || []).map((prod) => {
      const resolved = resolveProductPrice(prod, customerType, "withTax");
      const qty = Number(prod.quantity) || 1;
      const stock = Number(prod.stock ?? 0);
      const isVisible = prod.isVisible !== false;
      const isOutOfStock = stock <= 0;
      const isInsufficientStock = !isOutOfStock && qty > stock;
      const isAvailable = isVisible && !isOutOfStock && !isInsufficientStock;

      let unavailableReason = null;
      let unavailableMessage = null;
      if (!isVisible) {
        unavailableReason = "UNLISTED";
        unavailableMessage = "This product is currently unavailable";
      } else if (isOutOfStock) {
        unavailableReason = "OUT_OF_STOCK";
        unavailableMessage = "Out of stock";
      } else if (isInsufficientStock) {
        unavailableReason = "INSUFFICIENT_STOCK";
        unavailableMessage = `Only ${stock} available in stock`;
      }

      const itemTotal = Number((resolved.totalAmountWithTax * qty).toFixed(2));
      if (isAvailable) {
        recalculatedTotalPrice += itemTotal;
        availableCount += 1;
      } else {
        unavailableCount += 1;
      }

      const priceFields = buildUserProductPriceFields(prod, customerType);
      const numericOldPrice = computeCustomerOldPrice(priceFields.numericAmount, priceFields.discount);
      const hasDiscount = numericOldPrice !== null && numericOldPrice > priceFields.numericAmount;
      const itemObj = {
        ...prod,
        ...priceFields,
        hasDiscount,
        oldPrice: hasDiscount ? formatTwoDecimalString(numericOldPrice) : null,
        numericOldPrice: hasDiscount ? numericOldPrice : null,
        formattedOldPrice: hasDiscount ? formatIndianCurrency(numericOldPrice) : null,
        stock,
        unitPerBox: Number(prod.unitPerBox || 1),
        formattedItemTotal: formatIndianCurrency(itemTotal),
        displayItemTotal: formatIndianCurrency(itemTotal),
        itemTotal: formatTwoDecimalString(itemTotal),
        numericItemTotal: itemTotal,
        pricing: resolved.pricing,
        isVisible,
        isOutOfStock,
        isInsufficientStock,
        isAvailable,
        unavailableReason,
        unavailableMessage,
      };
      delete itemObj.wholesalerDeliveryNotePrice;
      delete itemObj.wholesalerDeliveryNoteDiscount;
      delete itemObj.wholesalerDeliveryNoteAmount;
      delete itemObj.retailerDeliveryNotePrice;
      delete itemObj.retailerDeliveryNoteDiscount;
      delete itemObj.retailerDeliveryNoteAmount;
      return itemObj;
    });
    const roundedTotalPrice = Number(recalculatedTotalPrice.toFixed(2));
    cart[0].totalPrice = formatTwoDecimalString(roundedTotalPrice);
    cart[0].numericTotalPrice = roundedTotalPrice;
    cart[0].formattedTotalPrice = formatIndianCurrency(roundedTotalPrice);
    cart[0].displayTotalPrice = formatIndianCurrency(roundedTotalPrice);
    cart[0].hasUnavailableItems = unavailableCount > 0;
    cart[0].unavailableCount = unavailableCount;
    cart[0].availableCount = availableCount;
    cart[0].canCheckout = unavailableCount === 0 && availableCount > 0;

    res.status(200).json({
      message: "Cart retrieved successfully",
      cart,
      success: true,
    });
  } catch (error) {
    console.error("error in getCart:", error);
    res.status(500).json({ message: "Internal server error", error: error.message, success: false });
  }
};
 
const deleteProduct = async (req, res) => {
  try {
    const userId = req.body?.userId || req.query?.userId || req.params?.userId;
    const productId = req.body?.productId || req.query?.productId || req.params?.productId;
 
    // Validate input
    if (!userId || !productId) {
      return res.status(400).json({ message: "Invalid input", success: false });
    }

    // Validate productId
    if (!mongoose.Types.ObjectId.isValid(productId)) {
      return res
        .status(400)
        .json({ message: "Invalid productId", success: false });
    }

    // Check if the user exists
    const userExists = await resolveCartUser(userId);
    if (!userExists) {
      return res
        .status(404)
        .json({ message: "User not found", success: false });
    }

    // Find the user's cart
    let cart = await Cart.findOne({ userId: userExists._id });
 
    if (!cart) {
      return res
        .status(404)
        .json({ message: "Cart not found", success: false });
    }
 
    // Check if the product exists in the cart
    const productIndex = cart.items.findIndex(
      (item) => item.productId.toString() === productId
    );
 
    if (productIndex === -1) {
      return res
        .status(404)
        .json({ message: "Product not found in cart", success: false });
    }
 
    // Remove the product from the cart
    const removedProduct = cart.items.splice(productIndex, 1)[0];
 
    // Update totalItems and totalPrice
    cart.totalItems -= 1;
    const product = await Product.findById(productId);
    
    // Save the updated cart
    await cart.save();

    if(cart.totalItems===0){
      await Cart.findByIdAndDelete(cart._id)
    }
 
    res.status(200).json({
      message: `${cart.totalItems!==0?'Product removed from cart successfully':'Cart deleted successfully'}`,
      success: true,
    });
  } catch (error) {
    console.log('error',error)
    res
      .status(500)
      .json({ message: "Internal server error", error, success: false });
  }
};
 
const updateProductQuantity = async (req, res) => {
  try {
    const userId = req.body?.userId || req.query?.userId || req.params?.userId;
    const productId = req.body?.productId || req.query?.productId || req.params?.productId;
    const quantity = req.body?.quantity !== undefined ? req.body.quantity : req.query?.quantity;
 
    // Validate input
    if (!userId || !productId || quantity === undefined) {
      return res.status(400).json({ message: "Invalid input", success: false });
    }

    // Validate productId
    if (!mongoose.Types.ObjectId.isValid(productId)) {
      return res
        .status(400)
        .json({ message: "Invalid productId", success: false });
    }

    // Check if the user exists
    const userExists = await resolveCartUser(userId);
    if (!userExists) {
      return res
        .status(404)
        .json({ message: "User not found", success: false });
    }

    // Find the user's cart
    let cart = await Cart.findOne({ userId: userExists._id });
 
    if (!cart) {
      return res
        .status(404)
        .json({ message: "Cart not found", success: false });
    }
 
    // Check if the product exists in the cart
    const productIndex = cart.items.findIndex(
      (item) => item.productId.toString() === productId
    );
 
    if (productIndex === -1) {
      return res
        .status(404)
        .json({ message: "Product not found in cart", success: false });
    }
 
    // Get the product details
    const product = await Product.findById(productId);
    if (!product) {
      return res
        .status(404)
        .json({ message: "Product not found", success: false });
    }

    if (quantity > 0 && product.isVisible === false) {
      return res
        .status(400)
        .json({ message: "Product is currently unavailable", success: false });
    }

    if (quantity > 0) {
      const availableStock = Number(product.stock ?? 0);
      if (availableStock <= 0) {
        return res
          .status(400)
          .json({ message: `'${product.name}' is currently out of stock`, success: false });
      }
      if (Number(quantity) > availableStock) {
        return res.status(400).json({
          message: `Only ${availableStock} units of '${product.name}' available in stock`,
          availableStock,
          success: false,
        });
      }
    }
 
    // Subtract the old quantity's price from the totalPrice
    const oldQuantity = cart.items[productIndex].quantity;
    
    // Update the quantity
    if (quantity > 0) {
      cart.items[productIndex].quantity = quantity;
      // Add the new quantity's price to the totalPrice
    } else {
      // If the quantity becomes 0 or less, remove the product from the cart
      cart.items.splice(productIndex, 1);
      cart.totalItems -= 1;
    }
    // Save the updated cart
    await cart.save();
 
    res.status(200).json({
      message: "Product quantity updated successfully",
      cart,
      success: true,
    });
  } catch (error) {
    res
      .status(500)
      .json({ message: "Internal server error", error, success: false });
  }
};
 
module.exports = {
  addProduct,
  getCart,
  deleteProduct,
  updateProductQuantity,
};