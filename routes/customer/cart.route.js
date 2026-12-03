const express = require("express");
const {getCart,addProduct, deleteProduct,updateProductQuantity} = require("../../controllers/customer/cart.controller");
const { applyCustomerIdentityLock } = require("../../middleware/customerAuth.middleware");
 
const cartRouter = express.Router();

// Enforce authenticated customer's token ID on all cart routes (both with and without :userId)
applyCustomerIdentityLock(cartRouter);

cartRouter.get("/", getCart);
cartRouter.get("/:userId", getCart);
cartRouter.post("/addProduct", addProduct);
cartRouter.delete("/deleteProduct", deleteProduct);
cartRouter.delete("/deleteProduct/:productId", deleteProduct);
cartRouter.delete("/deleteProduct/:userId/:productId", deleteProduct);
cartRouter.put("/updateProductQuantity", updateProductQuantity);
cartRouter.put("/updateProductQuantity/:productId", updateProductQuantity);
cartRouter.put("/updateProductQuantity/:userId/:productId", updateProductQuantity);
 
module.exports = cartRouter;