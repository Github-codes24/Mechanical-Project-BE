const express = require('express');
const { createOrder, getAllOrders, getOrderById, updateOrderById, deleteOrderById } = require('../controllers/supplierOrderController');
const supplierOrderRouter = express.Router();

supplierOrderRouter.post('/create', createOrder);
supplierOrderRouter.get('/getAll', getAllOrders);
supplierOrderRouter.get('/get/:id', getOrderById);
supplierOrderRouter.put('/update/:id', updateOrderById);
supplierOrderRouter.delete('/delete/:id', deleteOrderById);

module.exports = supplierOrderRouter;