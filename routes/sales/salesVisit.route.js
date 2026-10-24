const express = require("express");
const {
  getVisitFormCustomers,
  addVisit,
  getMyVisits,
  getVisitDetails,
} = require("../../controllers/sales/salesVisit.controller");
const { verifySalesExecutiveToken } = require("../../middleware/salesAuth.middleware");

const salesVisitRouter = express.Router();

// Apply sales executive authentication to all visit routes
salesVisitRouter.use(verifySalesExecutiveToken);

// 1. Form Helper: Customers Dropdown (Screen 2)
salesVisitRouter.get("/form/customers", getVisitFormCustomers);

// 2. Add Customer Visit (Screen 2 Action)
salesVisitRouter.post("/add", addVisit);
salesVisitRouter.post("/", addVisit);

// 3. My Visits List with Date Filters (Screen 4)
salesVisitRouter.get("/my-visits", getMyVisits);
salesVisitRouter.get("/", getMyVisits);

// 4. Single Visit Details
salesVisitRouter.get("/details/:visitId", getVisitDetails);
salesVisitRouter.get("/:visitId", getVisitDetails);

module.exports = salesVisitRouter;
