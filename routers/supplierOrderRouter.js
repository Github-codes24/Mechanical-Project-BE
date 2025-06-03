const express = require('express');
const {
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
    getSupplierOrderIds
} = require('../controllers/supplierOrderController');
const supplierOrderRouter = express.Router();

// Order routes

supplierOrderRouter.post('/create', createOrder);
supplierOrderRouter.get('/getAll', getAllOrders);
supplierOrderRouter.get('/get/:id', getOrderById);
supplierOrderRouter.put('/update/:id', updateOrderById);
supplierOrderRouter.delete('/delete/:id', deleteOrderById);

supplierOrderRouter.get('/ids/:supplierId', getSupplierOrderIds);

// Payment routes
supplierOrderRouter.post('/payment/add', addSupplierOrderPayment);
supplierOrderRouter.get('/payment/all', getAllSupplierPayments);
supplierOrderRouter.get('/payment/:paymentId', getParticularPayment);
supplierOrderRouter.put('/payment/:paymentId', updatePayment);
supplierOrderRouter.delete('/payment/:paymentId', deletePayment);

module.exports = supplierOrderRouter;