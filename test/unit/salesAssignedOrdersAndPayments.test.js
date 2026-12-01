const { describe, it, afterEach } = require("node:test");
const assert = require("node:assert");
const mongoose = require("mongoose");

const User = require("../../models/userModel");
const SalesOrder = require("../../models/salesOrderModel");
const Order = require("../../models/orderModel");
const Payment = require("../../models/paymentModel");
const KYC = require("../../models/kycModel");

const {
  buildExecutiveOrderScopeQuery,
  buildExecutivePaymentScopeQuery,
} = require("../../utils/customerAccessHelper");
const salesOrderController = require("../../controllers/sales/salesOrder.controller");
const salesPaymentController = require("../../controllers/sales/salesPayment.controller");
const salesDashboardController = require("../../controllers/sales/salesDashboard.controller");

const createMockRes = () => {
  const res = { statusCode: 200, body: null };
  res.status = (code) => {
    res.statusCode = code;
    return res;
  };
  res.json = (data) => {
    res.body = data;
    return res;
  };
  return res;
};

const makeChainableQuery = (resolvedValue) => {
  const chain = {
    select: () => chain,
    sort: () => chain,
    skip: () => chain,
    limit: () => chain,
    populate: () => chain,
    lean: () => Promise.resolve(resolvedValue),
    then: (resolve, reject) => Promise.resolve(resolvedValue).then(resolve, reject),
  };
  return chain;
};

describe("Sales App Assigned Customer Orders & Payments Unit Tests", () => {
  const restores = [];

  const stub = (obj, method, fn) => {
    const original = obj[method];
    obj[method] = fn;
    restores.push(() => {
      obj[method] = original;
    });
  };

  afterEach(() => {
    while (restores.length > 0) {
      restores.pop()();
    }
  });

  it("buildExecutiveOrderScopeQuery should include salesExecutiveId and assigned customer userIds", () => {
    const execId = new mongoose.Types.ObjectId();
    const custId = new mongoose.Types.ObjectId();
    const q = buildExecutiveOrderScopeQuery({ _id: execId }, [custId]);

    assert.ok(Array.isArray(q.$or));
    assert.deepStrictEqual(q.$or, [
      { salesExecutiveId: execId },
      { userId: { $in: [custId] } },
    ]);
  });

  it("buildExecutivePaymentScopeQuery should include salesExecutiveId and assigned customerId, userId, phoneNumber", () => {
    const execId = new mongoose.Types.ObjectId();
    const custId = new mongoose.Types.ObjectId();
    const q = buildExecutivePaymentScopeQuery(
      { _id: execId },
      {
        customerObjectIds: [custId],
        customerUserIds: ["CUST-001"],
        customerPhones: ["9876543210"],
      }
    );

    assert.ok(Array.isArray(q.$or));
    assert.strictEqual(q.$or.length, 4);
    assert.deepStrictEqual(q.$or[0], { salesExecutiveId: execId });
    assert.deepStrictEqual(q.$or[1], { customerId: { $in: [custId] } });
    assert.deepStrictEqual(q.$or[2], { userId: { $in: ["CUST-001"] } });
    assert.deepStrictEqual(q.$or[3], { phoneNumber: { $in: ["9876543210"] } });
  });

  it("getSalesExecutiveOrders should return assigned customer's customer-app Order and SalesOrder while deduplicating confirmedOrderId", async () => {
    const execId = new mongoose.Types.ObjectId();
    const otherExecId = new mongoose.Types.ObjectId();
    const assignedCustomerId = new mongoose.Types.ObjectId();
    const confirmedMainOrderId = new mongoose.Types.ObjectId();
    const customerDirectOrderId = new mongoose.Types.ObjectId();

    stub(User, "find", () =>
      makeChainableQuery([
        {
          _id: assignedCustomerId,
          userId: "U-100",
          fullName: "Assigned Workshop",
          phone: "9876543210",
        },
      ])
    );

    let salesOrderFindCount = 0;
    stub(SalesOrder, "find", () => {
      salesOrderFindCount += 1;
      if (salesOrderFindCount === 1) {
        return makeChainableQuery([{ confirmedOrderId: confirmedMainOrderId }]);
      }
      return makeChainableQuery([
        {
          _id: new mongoose.Types.ObjectId(),
          orderId: "ODN000000010",
          status: "Approved",
          salesExecutiveId: otherExecId,
          userId: { _id: assignedCustomerId, fullName: "Assigned Workshop", phone: "9876543210" },
          totalAmount: 1500,
          products: [{ productId: new mongoose.Types.ObjectId() }],
          createdAt: new Date("2026-12-01T10:00:00Z"),
        },
      ]);
    });

    let capturedOrderQuery = null;
    stub(Order, "find", (query) => {
      capturedOrderQuery = query;
      return makeChainableQuery([
        {
          _id: customerDirectOrderId,
          orderId: "ORD000000099",
          status: "Pending",
          orderCreatedBy: "user",
          salesExecutiveId: null,
          userId: { _id: assignedCustomerId, fullName: "Assigned Workshop", phone: "9876543210" },
          totalAmount: 2500,
          products: [{ productId: new mongoose.Types.ObjectId() }, { productId: new mongoose.Types.ObjectId() }],
          createdAt: new Date("2026-12-01T12:00:00Z"),
        },
      ]);
    });

    const req = {
      salesExecutive: { _id: execId, cities: ["Nagpur"] },
      query: { page: "1", limit: "10" },
    };
    const res = createMockRes();

    await salesOrderController.getSalesExecutiveOrders(req, res);

    assert.strictEqual(res.statusCode, 200);
    assert.strictEqual(res.body.success, true);
    assert.strictEqual(res.body.data.length, 2);
    // Deduplication filter sent to Order.find
    assert.ok(JSON.stringify(capturedOrderQuery).includes(confirmedMainOrderId.toString()));
    // Sorted newest first: Customer App Order first, other Exec's SalesOrder second
    assert.strictEqual(res.body.data[0].orderId, "ORD000000099");
    assert.strictEqual(res.body.data[0].source, "order");
    assert.strictEqual(res.body.data[0].isAddedByYou, false);
    assert.strictEqual(res.body.data[1].orderId, "ODN000000010");
    assert.strictEqual(res.body.data[1].source, "salesOrder");
    assert.strictEqual(res.body.data[1].isAddedByYou, false);
  });

  it("getSalesOrderDetails should allow viewing an assigned customer's Order even if created by admin/customer, and reject unassigned", async () => {
    const execId = new mongoose.Types.ObjectId();
    const assignedCustId = new mongoose.Types.ObjectId();
    const unassignedCustId = new mongoose.Types.ObjectId();
    const orderObjId = new mongoose.Types.ObjectId();

    // Case A: Assigned customer's order in main Order collection
    stub(SalesOrder, "findOne", () => makeChainableQuery(null));
    stub(Order, "findOne", () =>
      makeChainableQuery({
        _id: orderObjId,
        orderId: "ORD-777",
        status: "Approved",
        orderCreatedBy: "admin",
        salesExecutiveId: null,
        userId: {
          _id: assignedCustId,
          fullName: "Raj Auto",
          phone: "9998887776",
          customerType: "Wholesaler",
          salesExecutiveIds: [execId],
          isBlock: false,
        },
        products: [],
        totalAmount: 1000,
        paidAmount: 0,
        createdAt: new Date(),
      })
    );

    const resAllowed = createMockRes();
    await salesOrderController.getSalesOrderDetails(
      { salesExecutive: { _id: execId, cities: [] }, params: { orderId: orderObjId.toString() } },
      resAllowed
    );
    assert.strictEqual(resAllowed.statusCode, 200);
    assert.strictEqual(resAllowed.body.data.source, "order");
    assert.strictEqual(resAllowed.body.data.isAddedByYou, false);

    // Case B: Unassigned customer's order -> 403 Forbidden
    stub(Order, "findOne", () =>
      makeChainableQuery({
        _id: orderObjId,
        orderId: "ORD-888",
        status: "Pending",
        orderCreatedBy: "user",
        salesExecutiveId: null,
        userId: {
          _id: unassignedCustId,
          fullName: "Other City Shop",
          phone: "8888888888",
          customerType: "Wholesaler",
          salesExecutiveIds: [],
          isBlock: false,
        },
        products: [],
        totalAmount: 1000,
        createdAt: new Date(),
      })
    );

    const resDenied = createMockRes();
    await salesOrderController.getSalesOrderDetails(
      { salesExecutive: { _id: execId, cities: [] }, params: { orderId: orderObjId.toString() } },
      resDenied
    );
    assert.strictEqual(resDenied.statusCode, 403);
  });

  it("getSalesExecutivePayments should return payments of assigned customers created by admin/customer/other exec", async () => {
    const execId = new mongoose.Types.ObjectId();
    const otherExecId = new mongoose.Types.ObjectId();
    const assignedCustId = new mongoose.Types.ObjectId();

    stub(User, "find", () =>
      makeChainableQuery([
        {
          _id: assignedCustId,
          userId: "U-200",
          fullName: "Metro Spares",
          phone: "+919876501234",
        },
      ])
    );

    let capturedCountScope = null;
    const allCountQueries = [];
    stub(Payment, "countDocuments", (query) => {
      if (!capturedCountScope) capturedCountScope = query;
      allCountQueries.push(query);
      return Promise.resolve(2);
    });
    stub(Payment, "find", () =>
      makeChainableQuery([
        {
          _id: new mongoose.Types.ObjectId("6ab931c424f67b1151a19e9f"),
          transactionId: undefined,
          status: null,
          customerId: null,
          customerName: "Metro Spares",
          phoneNumber: "9876501234",
          paymentAmount: 5000,
          paymentMode: "Online",
          createdBy: "",
          salesExecutiveId: null,
          createdAt: new Date("2026-12-01T11:00:00Z"),
        },
        {
          _id: new mongoose.Types.ObjectId(),
          transactionId: "TRN0000102",
          status: "Pending",
          customerId: assignedCustId,
          customerName: "Metro Spares",
          phoneNumber: "9876501234",
          paymentAmount: 2000,
          paymentMode: "UPI",
          createdBy: "salesExecutive",
          salesExecutiveId: otherExecId,
          salesExecutiveName: "Other Rep",
          createdAt: new Date("2026-12-01T09:00:00Z"),
        },
      ])
    );

    const req = {
      salesExecutive: { _id: execId, cities: [] },
      query: { page: "1", limit: "10", status: "all" },
    };
    const res = createMockRes();

    await salesPaymentController.getSalesExecutivePayments(req, res);

    assert.strictEqual(res.statusCode, 200);
    assert.strictEqual(res.body.success, true);
    assert.strictEqual(res.body.data.length, 2);
    const scopeJson = JSON.stringify(capturedCountScope);
    assert.ok(scopeJson.includes("9876501234"));
    assert.ok(scopeJson.includes(assignedCustId.toString()));
    // Excludes zero-amount order ledger debits
    assert.ok(scopeJson.includes('"$gt":0'));
    // Approved tab counts include legacy payments without a status field
    const approvedCountJson = JSON.stringify(allCountQueries[2]);
    assert.ok(approvedCountJson.includes('"$nin"'));
    // Normalizes legacy Online mode -> UPI/NEFT, synthetic TRN without #, status -> Approved, resolves customerId
    assert.strictEqual(res.body.data[0].transactionId, "TRN1A19E9F");
    assert.strictEqual(res.body.data[0].formattedTransactionId, "#TRN1A19E9F");
    assert.strictEqual(res.body.data[0].status, "Approved");
    assert.strictEqual(res.body.data[0].paymentMode, "UPI/NEFT");
    assert.strictEqual(res.body.data[0].customerId.toString(), assignedCustId.toString());
    assert.strictEqual(res.body.data[0].isAddedByYou, false);
  });

  it("getSalesPaymentDetails should allow payment belonging to assigned customer even if created by another executive", async () => {
    const execId = new mongoose.Types.ObjectId();
    const otherExecId = new mongoose.Types.ObjectId();
    const assignedCustId = new mongoose.Types.ObjectId();
    const paymentId = new mongoose.Types.ObjectId();

    stub(Payment, "findById", () =>
      makeChainableQuery({
        _id: paymentId,
        transactionId: "TRN999",
        customerId: assignedCustId,
        customerName: "Nagpur Retailer",
        phoneNumber: "9123456780",
        paymentAmount: 1500,
        paymentMode: "Cash",
        status: "Approved",
        salesExecutiveId: otherExecId,
        createdAt: new Date(),
      })
    );

    stub(User, "findById", () =>
      makeChainableQuery({
        _id: assignedCustId,
        fullName: "Nagpur Retailer",
        phone: "9123456780",
        city: "Nagpur",
        customerType: "Retailer",
        isBlock: false,
      })
    );

    const res = createMockRes();
    await salesPaymentController.getSalesPaymentDetails(
      { salesExecutive: { _id: execId, cities: ["Nagpur"] }, params: { paymentId: paymentId.toString() } },
      res
    );

    assert.strictEqual(res.statusCode, 200);
    assert.strictEqual(res.body.success, true);
    assert.strictEqual(res.body.data.transactionId, "TRN999");
  });

  it("getDashboardData snapshot and orders.preview should reflect assigned customers' orders across collections", async () => {
    const execId = new mongoose.Types.ObjectId();
    const custId = new mongoose.Types.ObjectId();

    stub(User, "countDocuments", () => Promise.resolve(2));
    stub(User, "find", () =>
      makeChainableQuery([{ _id: custId, userId: "U1", fullName: "Cust A", phone: "9000000001" }])
    );
    stub(User, "aggregate", () =>
      Promise.resolve([{ totalCount: [], totalOutstandingSum: [], preview: [] }])
    );
    stub(KYC, "find", () => makeChainableQuery([]));

    stub(SalesOrder, "find", (query) => {
      if (query && query.confirmedOrderId) return makeChainableQuery([]);
      return makeChainableQuery([
        {
          _id: new mongoose.Types.ObjectId(),
          orderId: "ODN10",
          status: "Pending",
          userId: custId,
          totalAmount: 1000,
          createdAt: new Date(),
        },
      ]);
    });

    stub(Order, "find", () =>
      makeChainableQuery([
        {
          _id: new mongoose.Types.ObjectId(),
          orderId: "ORD20",
          status: "Approved",
          orderCreatedBy: "user",
          userId: custId,
          totalAmount: 2000,
          createdAt: new Date(),
        },
      ])
    );

    const res = createMockRes();
    await salesDashboardController.getDashboardData(
      { salesExecutive: { _id: execId, executiveName: "Ravi", cities: ["Nagpur"] }, query: {} },
      res
    );

    assert.strictEqual(res.statusCode, 200);
    assert.strictEqual(res.body.data.snapshot.totalOrder, 2);
    assert.strictEqual(res.body.data.snapshot.pendingOrder, 1);
    assert.strictEqual(res.body.data.snapshot.approvedOrder, 1);
    assert.strictEqual(res.body.data.orders.totalCount, 2);
    assert.strictEqual(res.body.data.orders.preview.length, 2);
  });
});
