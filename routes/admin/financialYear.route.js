const express = require("express");
const {
  getAllFinancialYears,
  createFinancialYear,
  setActiveFinancialYear,
  toggleLockFinancialYear,
} = require("../../controllers/admin/financialYear.controller");

const financialYearRouter = express.Router();

financialYearRouter.get("/getAll", getAllFinancialYears);
financialYearRouter.post("/create", createFinancialYear);
financialYearRouter.put("/activate/:id", setActiveFinancialYear);
financialYearRouter.put("/toggle-lock/:id", toggleLockFinancialYear);

module.exports = financialYearRouter;
