const { describe, it } = require("node:test");
const assert = require("node:assert");
const {
  checkAndNotifyLowStock,
  checkAllProductsLowStock,
} = require("../../utils/inventoryNotificationHelper");

describe("Inventory Notification Helper - Unit Tests", () => {
  it("should export checkAndNotifyLowStock and checkAllProductsLowStock as functions", () => {
    assert.strictEqual(typeof checkAndNotifyLowStock, "function");
    assert.strictEqual(typeof checkAllProductsLowStock, "function");
  });

  it("should return null gracefully when product or product._id is missing", async () => {
    const res1 = await checkAndNotifyLowStock(null);
    assert.strictEqual(res1, null);

    const res2 = await checkAndNotifyLowStock({});
    assert.strictEqual(res2, null);

    const res3 = await checkAndNotifyLowStock({ name: "Test Product" });
    assert.strictEqual(res3, null);
  });
});
