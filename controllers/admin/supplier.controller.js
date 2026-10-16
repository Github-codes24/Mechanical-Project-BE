const Supplier = require('../../models/supplierModel');
const SupplierOrder = require('../../models/supplierOrderModel');
const SupplierPayment = require('../../models/supplierPaymentModel');

// Create a new supplier
const createSupplier = async (req, res) => {
    try {
        const { supplier_name, supplier_Mobile, supplier_email, supplier_address, gstNumber } = req.body;

        // Validate the request body
        if (!supplier_name || !supplier_Mobile || !supplier_address ) {
            return res.status(400).json({ success: false, message: 'All fields are required' });
        }
        // Validate the mobile number format
        const mobileRegex = /^[0-9]{10}$/;
        if (!mobileRegex.test(supplier_Mobile)) {
            return res.status(400).json({ success: false, message: 'Invalid mobile number format' });
        }
        // Validate the email format
        const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
        if (supplier_email && !supplier_email.trim()) {
            if (!emailRegex.test(supplier_email)) {
                return res.status(400).json({ success: false, message: 'Invalid email format' });
            }
        }
        // Check if the supplier already exists
        const existingSupplier = await Supplier.findOne({ supplier_Mobile });
        if (existingSupplier) {
            return res.status(400).json({ success: false, message: 'Supplier already exists with number' });
        }

        // Create a new supplier
        const newSupplier = new Supplier({
            supplier_name,
            supplier_Mobile,
            supplier_email,
            supplier_address,
            gstNumber,
            totalOrdersPendingAmount: 0
        });

        await newSupplier.save();
        res.status(201).json({ success: true, message: 'Supplier created successfully', data: newSupplier });
    } catch (error) {
        res.status(500).json({ success: false, message: 'Error creating supplier', error: error.message });
    }
};

// Get all suppliers
const getAllSuppliers = async (req, res) => {
    try {
        const { page = 1, limit = 10, searchTitle } = req.query; // Default to page 1 and limit 10
        const skip = (page - 1) * limit;

        const query = [];
        if (searchTitle) {
            const regex = new RegExp(searchTitle, 'i'); // Case-insensitive search
            query.push({
                $match: {
                    $or: [
                        { supplier_name: regex },
                        { supplier_Mobile: regex },
                        { supplier_email: regex },
                        { supplier_address: regex }
                    ]
                }
            });
        }
        query.push(
            { $sort: { createdAt: 1, _id: 1 } }, // Sort by creation date, ascending (newest record at the end)
            { $skip: skip },
            { $limit: parseInt(limit) }
        );
        const suppliers = await Supplier.aggregate(query);
        const totalSuppliers = await Supplier.countDocuments(searchTitle ? { 
            $or: [
                { supplier_name: new RegExp(searchTitle, 'i') },
                { supplier_Mobile: new RegExp(searchTitle, 'i') },
                { supplier_email: new RegExp(searchTitle, 'i') },
                { supplier_address: new RegExp(searchTitle, 'i') }
            ]
        } : {});
        const totalPages = Math.ceil(totalSuppliers / limit);

        // Return the suppliers with pagination details
        res.status(200).json({
            success: true,
            message: 'Suppliers retrieved successfully',
            data: suppliers,
            totalSuppliers,
            totalPages,
            currentPage: parseInt(page),
             limit : parseInt(limit)
        });
    } catch (error) {
        res.status(500).json({ success: false, message: 'Error retrieving suppliers', error: error.message });
    }
};

// Get a supplier by ID
const getSupplierById = async (req, res) => {
    try {
        const { id } = req.params;
        const supplier = await Supplier.findById(id);
        if (!supplier) {
            return res.status(404).json({ success: false, message: 'Supplier not found' });
        }
        res.status(200).json({ success: true, message: 'Supplier retrieved successfully', data: supplier });
    } catch (error) {
        res.status(500).json({ success: false, message: 'Error retrieving supplier', error: error.message });
    }
};

// Update a supplier
const updateSupplier = async (req, res) => {
    try {
        const { id } = req.params;
        const { supplier_name, supplier_Mobile, supplier_email, supplier_address, gstNumber } = req.body;

        // Validate the mobile number format
        if (supplier_Mobile && !/^[0-9]{10}$/.test(supplier_Mobile)) {
            return res.status(400).json({ success: false, message: 'Invalid mobile number format' });
        }
        // Validate the email format
        if (supplier_email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(supplier_email)) {
            return res.status(400).json({ success: false, message: 'Invalid email format' });
        }
        // Check if the supplier exists
        const existingSupplier = await Supplier.findById(id);
        if (!existingSupplier) {
            return res.status(404).json({ success: false, message: 'Supplier not found' });
        }

        // Update the supplier
        existingSupplier.supplier_name = supplier_name || existingSupplier.supplier_name;
        existingSupplier.supplier_Mobile = supplier_Mobile || existingSupplier.supplier_Mobile;
        existingSupplier.supplier_email = supplier_email || existingSupplier.supplier_email;
        existingSupplier.supplier_address = supplier_address || existingSupplier.supplier_address;
        existingSupplier.gstNumber = gstNumber || existingSupplier.gstNumber;

        await existingSupplier.save();
        res.status(200).json({ success: true, message: 'Supplier updated successfully', data: existingSupplier });
    } catch (error) {
        res.status(500).json({ success: false, message: 'Error updating supplier', error: error.message });
    }
};

// Delete a supplier
const deleteSupplier = async (req, res) => {
    try {
        const { id } = req.params;

        // Check if the supplier exists
        const existingSupplier = await Supplier.findById(id);
        if (!existingSupplier) {
            return res.status(404).json({ success: false, message: 'Supplier not found' });
        }

        // // Check if supplier has any pending amount
        // if (existingSupplier.totalOrdersPendingAmount > 0) {
        //     return res.status(400).json({ 
        //         success: false, 
        //         message: 'Cannot delete supplier with pending amount. Please clear all pending amounts first.' 
        //     });
        // }

        // Delete all orders associated with this supplier
        const deletedOrders = await SupplierOrder.deleteMany({ supplierId: id });

        // Delete all payments associated with this supplier
        const deletedPayments = await SupplierPayment.deleteMany({ 
            phoneNumber: existingSupplier.supplier_Mobile 
        });

        // Delete the supplier
        await Supplier.findByIdAndDelete(id);

        res.status(200).json({ 
            success: true, 
            message: 'Supplier and associated data deleted successfully',
            data: {
                deletedOrdersCount: deletedOrders.deletedCount,
                deletedPaymentsCount: deletedPayments.deletedCount
            }
        });
    } catch (error) {
        res.status(500).json({ success: false, message: 'Error deleting supplier', error: error.message });
    }
};

// Export the controller functions
module.exports = {
    createSupplier,
    getAllSuppliers,
    getSupplierById,
    updateSupplier,
    deleteSupplier
};