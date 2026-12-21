const Order = require("../models/orderModel");
const { getFYFromDate } = require("./financialYearHelper");

const generateOrderId = async (orderDate = new Date(), isDeliveryMemo = false) => {
  try {
    const { shortCode } = getFYFromDate(orderDate);
    const prefix = `${isDeliveryMemo ? "DM" : "INV"}/${shortCode}/`;
    const lastOrder = await Order.findOne(
      { orderId: { $regex: new RegExp(`^${prefix.replace("/", "\\/")}`) } },
      null,
      { sort: { _id: -1 } }
    ).lean();

    if (lastOrder?.orderId) {
      const lastSeq = parseInt(lastOrder.orderId.split("/").pop(), 10) || 0;
      return `${prefix}${(lastSeq + 1).toString().padStart(5, "0")}`;
    }
    return `${prefix}00001`;
  } catch (error) {
    console.error("Error generating order ID:", error);
    return null;
  }
};

module.exports = generateOrderId;
   