const SupplierOrder = require("../models/supplierOrderModel");

const generateSupplierOrderId = async () => {
    try {
        const lastOrder = await SupplierOrder.findOne({}, null, { sort: { _id: -1 } });
        if (lastOrder) {
            const orderId = parseInt(lastOrder.orderId.slice(8)) + 1;
            return `SORD-MH${orderId.toString().padStart(5, "0")}`;
        } else {
            return "SORD-MH00001";
        }
    } catch (error) {
        console.error("Error generating supplier order ID:", error);
        return null;
    }
}

module.exports = generateSupplierOrderId; 