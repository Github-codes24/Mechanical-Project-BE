const express = require('express');
const {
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
} = require('../../controllers/admin/supplierOrder.controller');
const supplierOrderRouter = express.Router();

//summary routes
supplierOrderRouter.get('/summary', supplierOrderSummary);
supplierOrderRouter.get('/summary/invoice/:invoiceId', getSupplierOrderInvoice);
supplierOrderRouter.get('/summary/:orderId', viewSupplierOrderSummaryDetails);
supplierOrderRouter.delete('/deleteSummary/:orderId', deleteOrder);

// Invoice route for printing & preview
supplierOrderRouter.get('/invoice/:invoiceId', getSupplierOrderInvoice);
// Order routes

supplierOrderRouter.post('/create', createOrder);
supplierOrderRouter.get('/getAll', getAllOrders);
supplierOrderRouter.get('/get/:id', getOrderById);
supplierOrderRouter.put('/update/:id', updateOrderById);
supplierOrderRouter.delete('/delete/:id', deleteOrderById);

supplierOrderRouter.get('/ids/:supplierId', getSupplierOrderIds);

supplierOrderRouter.get('/getAllSuppliersWithSpecificFields', getAllSuppliersWithSpecificFields);

// Payment routes


supplierOrderRouter.post('/payment/addSupplierOrderPayment', addSupplierOrderPayment);
supplierOrderRouter.post('/payment/addSupplierOrderWithTaxPayment', addSupplierOrderWithTaxPayment);
supplierOrderRouter.post('/payment/addSupplierOrderWithoutTaxPayment', addSupplierOrderWithoutTaxPayment);
supplierOrderRouter.get('/payment/all', getAllSupplierPayments);
supplierOrderRouter.get('/payment/:paymentId', getParticularPayment);
supplierOrderRouter.put('/payment/:paymentId', updatePayment);
supplierOrderRouter.delete('/payment/:paymentId', deletePayment);

supplierOrderRouter.get('/payments/suppliers', getAllSuppliersFromPayments);
supplierOrderRouter.get('/payments/supplier/:supplierId', getSupplierPayments);
// Admin route to get all suppliers' payments
supplierOrderRouter.get('/payments/all', getAllSuppliersPayments);

module.exports = supplierOrderRouter;