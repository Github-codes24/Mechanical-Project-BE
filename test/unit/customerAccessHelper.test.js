const { describe, it } = require("node:test");
const assert = require("node:assert");
const mongoose = require("mongoose");
const {
  getExecutiveCities,
  getExecutiveCustomerFilter,
  isCustomerVisibleToExecutive,
} = require("../../utils/customerAccessHelper");

describe("Customer Access Helper Unit Tests", () => {
  const execId = new mongoose.Types.ObjectId();
  const otherExecId = new mongoose.Types.ObjectId();

  it("should normalize and deduplicate cities correctly", () => {
    const executive = {
      _id: execId,
      cities: ["Nagpur", "pune", "  NAGPUR  ", "Akot", ""],
      city: "pune",
    };
    const cities = getExecutiveCities(executive);
    assert.deepStrictEqual(cities, ["Nagpur", "pune", "Akot"]);
  });

  it("should build correct filter when executive has assigned cities", () => {
    const executive = {
      _id: execId,
      cities: ["Nagpur", "Pune"],
    };
    const filter = getExecutiveCustomerFilter(executive);

    assert.strictEqual(filter.isBlock, false);
    assert.ok(Array.isArray(filter.$or));
    assert.strictEqual(filter.$or.length, 2);

    // Retailer condition
    const retailerCond = filter.$or[0];
    assert.ok(retailerCond.customerType);
    assert.ok(Array.isArray(retailerCond.$or));

    // Direct assignment / added by executive condition
    const assignedCond = filter.$or[1];
    assert.deepStrictEqual(assignedCond.$or, [
      { salesExecutiveIds: execId },
      { salesExecutiveId: execId },
    ]);
  });

  it("should fallback to directly assigned or created customers if executive has no cities", () => {
    const executive = {
      _id: execId,
      cities: [],
      city: "",
    };
    const filter = getExecutiveCustomerFilter(executive);

    assert.strictEqual(filter.isBlock, false);
    assert.deepStrictEqual(filter.$or, [
      { salesExecutiveIds: execId },
      { salesExecutiveId: execId },
    ]);
  });

  it("should verify customer visibility in-memory: Retailers", () => {
    const executive = {
      _id: execId,
      cities: ["Nagpur", "Pune"],
    };

    // Retailer in assigned city via city field
    assert.strictEqual(
      isCustomerVisibleToExecutive(
        { customerType: "Retailer", city: "Nagpur", isBlock: false },
        executive
      ),
      true
    );

    // Retailer in assigned city via address text fallback
    assert.strictEqual(
      isCustomerVisibleToExecutive(
        { customerType: "Retailer", address: "Shop 4, Wadi, Nagpur", isBlock: false },
        executive
      ),
      true
    );

    // Retailer in another city but not added by executive
    assert.strictEqual(
      isCustomerVisibleToExecutive(
        { customerType: "Retailer", address: "Anjangoan Surji", isBlock: false },
        executive
      ),
      false
    );

    // Retailer in another city but ADDED by executive (salesExecutiveId)
    assert.strictEqual(
      isCustomerVisibleToExecutive(
        { customerType: "Retailer", address: "Anjangoan Surji", salesExecutiveId: execId, isBlock: false },
        executive
      ),
      true
    );

    // Retailer added by executive with no cities assigned
    assert.strictEqual(
      isCustomerVisibleToExecutive(
        { customerType: "Retailer", address: "Anywhere", salesExecutiveIds: [execId], isBlock: false },
        { _id: execId, cities: [] }
      ),
      true
    );

    // Blocked retailer
    assert.strictEqual(
      isCustomerVisibleToExecutive(
        { customerType: "Retailer", city: "Nagpur", isBlock: true },
        executive
      ),
      false
    );
  });

  it("should verify customer visibility in-memory: Wholesalers", () => {
    const executive = {
      _id: execId,
      cities: ["Nagpur"],
    };

    // Wholesaler assigned via salesExecutiveId
    assert.strictEqual(
      isCustomerVisibleToExecutive(
        { customerType: "Wholesaler", salesExecutiveId: execId, isBlock: false },
        executive
      ),
      true
    );

    // Wholesaler assigned via salesExecutiveIds array
    assert.strictEqual(
      isCustomerVisibleToExecutive(
        { customerType: "Wholesaler", salesExecutiveIds: [otherExecId, execId], isBlock: false },
        executive
      ),
      true
    );

    // Wholesaler assigned to someone else
    assert.strictEqual(
      isCustomerVisibleToExecutive(
        { customerType: "Wholesaler", salesExecutiveIds: [otherExecId], isBlock: false },
        executive
      ),
      false
    );

    // Wholesaler with no executive assigned
    assert.strictEqual(
      isCustomerVisibleToExecutive(
        { customerType: "Wholesaler", salesExecutiveIds: [], isBlock: false },
        executive
      ),
      false
    );
  });
});
