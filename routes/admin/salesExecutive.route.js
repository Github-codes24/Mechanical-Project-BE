const express = require("express");
const multer = require("multer");
const { storage } = require("../../utils/cloudinary");
const {
  createSalesExecutive,
  updateSalesExecutive,
  deleteSalesExecutive,
  getAllSalesExecutives,
  getSalesExecutiveById,
  toggleSalesExecutiveStatus,
  assignWholesalersToExecutive,
  unassignWholesalerFromExecutive,
  getAvailableWholesalersForExecutive,
} = require("../../controllers/admin/salesExecutive.controller");

const upload = multer({ storage });
const salesExecutiveRouter = express.Router();

// 1. Create / Add Sales Executive
salesExecutiveRouter.post("/create", upload.fields([{ name: "image", maxCount: 1 }]), createSalesExecutive);
salesExecutiveRouter.post("/add", upload.fields([{ name: "image", maxCount: 1 }]), createSalesExecutive);
salesExecutiveRouter.post("/", upload.fields([{ name: "image", maxCount: 1 }]), createSalesExecutive);

// 2. View All Sales Executives (Pagination, Search, Date Filters)
salesExecutiveRouter.get("/getAll", getAllSalesExecutives);
salesExecutiveRouter.get("/", getAllSalesExecutives);

// 3. View Single Sales Executive By ID (Mongo _id)
salesExecutiveRouter.get("/getById/:id", getSalesExecutiveById);
salesExecutiveRouter.get("/:id", getSalesExecutiveById);

// 4. Quick Toggle Status (Active / Inactive)
salesExecutiveRouter.patch("/status/:id", toggleSalesExecutiveStatus);
salesExecutiveRouter.put("/status/:id", toggleSalesExecutiveStatus);
salesExecutiveRouter.patch("/:id/status", toggleSalesExecutiveStatus);
salesExecutiveRouter.put("/:id/status", toggleSalesExecutiveStatus);

// 5. Update / Edit Sales Executive
salesExecutiveRouter.put("/update/:id", upload.fields([{ name: "image", maxCount: 1 }]), updateSalesExecutive);
salesExecutiveRouter.put("/:id", upload.fields([{ name: "image", maxCount: 1 }]), updateSalesExecutive);

// 6. Delete Sales Executive
salesExecutiveRouter.delete("/delete/:id", deleteSalesExecutive);
salesExecutiveRouter.delete("/:id", deleteSalesExecutive);

// 7. Wholesaler Assignment Routes (Bidirectional assignment)
salesExecutiveRouter.get("/:id/available-wholesalers", getAvailableWholesalersForExecutive);
salesExecutiveRouter.post("/:id/wholesalers", assignWholesalersToExecutive);
salesExecutiveRouter.delete("/:id/wholesalers/:wholesalerId", unassignWholesalerFromExecutive);

module.exports = salesExecutiveRouter;
