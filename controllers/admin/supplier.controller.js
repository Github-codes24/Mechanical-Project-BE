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

// Get all suppliers with advanced search, filtering, order counts, and summary metrics
const getAllSuppliers = async (req, res) => {
    try {
        const {
            page = 1,
            limit = 10,
            searchTitle = "",
            hasPendingDues = "all", // 'all', 'yes', 'no'
            gstStatus = "all", // 'all', 'registered', 'unregistered'
            startDate,
            endDate,
            sortOrder = 1, // 1 for asc, -1 for desc
            sortBy = "createdAt",
        } = req.query;

        const skip = (parseInt(page) - 1) * parseInt(limit);
        const parsedSortOrder = parseInt(sortOrder) === -1 ? -1 : 1;

        const matchConditions = {};

        if (searchTitle && searchTitle.trim()) {
            const regex = new RegExp(searchTitle.trim(), 'i');
            matchConditions.$or = [
                { supplier_name: regex },
                { supplier_Mobile: regex },
                { supplier_email: regex },
                { supplier_address: regex },
                { gstNumber: regex },
            ];
        }

        if (gstStatus === "registered") {
            matchConditions.gstNumber = { $nin: [null, ""] };
        } else if (gstStatus === "unregistered") {
            matchConditions.$or = [{ gstNumber: null }, { gstNumber: "" }];
        }

        if (startDate || endDate) {
            matchConditions.createdAt = {};
            if (startDate) {
                const s = new Date(startDate);
                s.setHours(0, 0, 0, 0);
                matchConditions.createdAt.$gte = s;
            }
            if (endDate) {
                const e = new Date(endDate);
                e.setHours(23, 59, 59, 999);
                matchConditions.createdAt.$lte = e;
            }
        }

        const basePipeline = [
            { $match: matchConditions },
            {
                $lookup: {
                    from: "supplierorders",
                    localField: "_id",
                    foreignField: "supplierId",
                    pipeline: [{ $count: "count" }],
                    as: "orderData",
                },
            },
            {
                $addFields: {
                    orderCount: { $ifNull: [{ $arrayElemAt: ["$orderData.count", 0] }, 0] },
                    totalPendingDues: {
                        $add: [
                            { $ifNull: ["$totalWithTaxOrdersPendingAmount", 0] },
                            { $ifNull: ["$totalWithoutTaxOrdersPendingAmount", 0] },
                        ],
                    },
                },
            },
            {
                $project: {
                    orderData: 0,
                },
            },
        ];

        if (hasPendingDues === "yes") {
            basePipeline.push({
                $match: {
                    totalPendingDues: { $gt: 0 },
                },
            });
        } else if (hasPendingDues === "no") {
            basePipeline.push({
                $match: {
                    totalPendingDues: { $lte: 0 },
                },
            });
        }

        const sortStage = { [sortBy]: parsedSortOrder, _id: 1 };

        const facetPipeline = [
            ...basePipeline,
            {
                $facet: {
                    data: [
                        { $sort: sortStage },
                        { $skip: skip },
                        { $limit: parseInt(limit) },
                    ],
                    totalCount: [{ $count: "count" }],
                },
            },
        ];

        const [facetResult, summaryAgg, totalOrdersCount] = await Promise.all([
            Supplier.aggregate(facetPipeline),
            Supplier.aggregate([
                {
                    $group: {
                        _id: null,
                        totalSuppliers: { $sum: 1 },
                        totalWithTaxDues: { $sum: { $ifNull: ["$totalWithTaxOrdersPendingAmount", 0] } },
                        totalWithoutTaxDues: { $sum: { $ifNull: ["$totalWithoutTaxOrdersPendingAmount", 0] } },
                        withGstCount: {
                            $sum: {
                                $cond: [
                                    { $and: [{ $ne: ["$gstNumber", null] }, { $ne: ["$gstNumber", ""] }] },
                                    1,
                                    0,
                                ],
                            },
                        },
                        withPendingDuesCount: {
                            $sum: {
                                $cond: [
                                    {
                                        $gt: [
                                            {
                                                $add: [
                                                    { $ifNull: ["$totalWithTaxOrdersPendingAmount", 0] },
                                                    { $ifNull: ["$totalWithoutTaxOrdersPendingAmount", 0] },
                                                ],
                                            },
                                            0,
                                        ],
                                    },
                                    1,
                                    0,
                                ],
                            },
                        },
                    },
                },
            ]),
            SupplierOrder.countDocuments(),
        ]);

        const suppliers = facetResult[0]?.data || [];
        const totalSuppliers = facetResult[0]?.totalCount[0]?.count || 0;
        const totalPages = Math.ceil(totalSuppliers / parseInt(limit)) || (totalSuppliers === 0 ? 0 : 1);

        const totalPayableDues =
            (summaryAgg[0]?.totalWithTaxDues || 0) + (summaryAgg[0]?.totalWithoutTaxDues || 0);

        const summary = {
            totalSuppliers: summaryAgg[0]?.totalSuppliers || 0,
            withPendingDuesCount: summaryAgg[0]?.withPendingDuesCount || 0,
            withGstCount: summaryAgg[0]?.withGstCount || 0,
            totalPayableDues,
            totalOrdersCount: totalOrdersCount || 0,
        };

        // Return suppliers with summary and pagination details
        res.status(200).json({
            success: true,
            message: 'Suppliers retrieved successfully',
            data: suppliers,
            suppliers,
            totalSuppliers,
            totalPages,
            currentPage: parseInt(page),
            limit: parseInt(limit),
            summary,
        });
    } catch (error) {
        res.status(500).json({ success: false, message: 'Error retrieving suppliers', error: error.message });
    }
};

// Get a supplier by ID
const getSupplierById = async (req, res) => {
    try {
        const { id } = req.params;
        const supplier = await Supplier.findById(id).lean();
        if (supplier) {
            const orderCount = await SupplierOrder.countDocuments({ supplier_id: id });
            supplier.orderCount = orderCount;
        }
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
        const { force } = req.query;

        // Check if the supplier exists
        const existingSupplier = await Supplier.findById(id);
        if (!existingSupplier) {
            return res.status(404).json({ success: false, message: 'Supplier not found' });
        }

        const totalPending =
            (Number(existingSupplier.totalWithTaxOrdersPendingAmount) || 0) +
            (Number(existingSupplier.totalWithoutTaxOrdersPendingAmount) || 0);

        if (totalPending > 0 && force !== "true") {
            return res.status(400).json({
                success: false,
                hasPendingDues: true,
                totalPending,
                message: `Cannot delete supplier '${existingSupplier.supplier_name}' because there are pending payable dues of ₹${totalPending.toLocaleString('en-IN')}. Please settle all dues first, or confirm forced deletion.`,
            });
        }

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