const { describe, it, before, after } = require('node:test');
const assert = require('node:assert');
const http = require('node:http');

process.env.NODE_ENV = 'test';
const { app } = require('../../index');

const mongoose = require('mongoose');

describe('Routes Integration Tests', () => {
  let server;
  let baseUrl;

  before(async () => {
    await new Promise((resolve) => {
      server = http.createServer(app);
      server.listen(0, () => {
        const port = server.address().port;
        baseUrl = `http://127.0.0.1:${port}`;
        resolve();
      });
    });
  });

  after(async () => {
    if (server) {
      await new Promise((resolve) => server.close(resolve));
    }
    await mongoose.disconnect();
  });

  describe('Root and Not-Found Handling', () => {
    it('GET / should return 200 and Welcome message', async () => {
      const res = await fetch(`${baseUrl}/`);
      assert.strictEqual(res.status, 200);
      const text = await res.text();
      assert.ok(text.includes('Welcome to Mechanical-App Project'));
    });

    it('GET /api/unknown-route should return 404 Route Not Found', async () => {
      const res = await fetch(`${baseUrl}/api/unknown-route`);
      assert.strictEqual(res.status, 404);
    });
  });

  describe('Customer Routes Integration', () => {
    it('POST /api/user/register should reach customer route (400 on empty body, NOT 404)', async () => {
      const res = await fetch(`${baseUrl}/api/user/register`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({})
      });
      assert.strictEqual(res.status, 400);
      const data = await res.json();
      assert.strictEqual(data.success, false);
      assert.strictEqual(data.message, 'userId and mpin are required');
    });

    it('POST /api/user/login should reach customer route (400 on empty body, NOT 404)', async () => {
      const res = await fetch(`${baseUrl}/api/user/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({})
      });
      assert.strictEqual(res.status, 400);
    });

    it('POST /api/user/cart/addProduct should reach cart route (400 on empty body, NOT 404)', async () => {
      const res = await fetch(`${baseUrl}/api/user/cart/addProduct`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({})
      });
      assert.strictEqual(res.status, 400);
      const data = await res.json();
      assert.strictEqual(data.success, false);
    });

    it('POST /api/user/productReview/addReview should reach review route (400 on empty body, NOT 404)', async () => {
      const res = await fetch(`${baseUrl}/api/user/productReview/addReview`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({})
      });
      assert.strictEqual(res.status, 400);
      const data = await res.json();
      assert.strictEqual(data.success, false);
    });
  });

  describe('Orders & Supplier Order Routes Integration', () => {
    it('POST /api/user/orders/createOrder should reach orders route (400 on empty body, NOT 404)', async () => {
      const res = await fetch(`${baseUrl}/api/user/orders/createOrder`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({})
      });
      assert.strictEqual(res.status, 400);
      const data = await res.json();
      assert.strictEqual(data.success, false);
      assert.strictEqual(data.message, 'userId is required');
    });

    it('GET /api/user/orders/paymentHistory/:userId should reach route (400 on invalid userId, NOT 404)', async () => {
      const res = await fetch(`${baseUrl}/api/user/orders/paymentHistory/invalid-id`);
      assert.strictEqual(res.status, 400);
      const data = await res.json();
      assert.strictEqual(data.success, false);
      assert.strictEqual(data.message, 'Invalid userId');
    });

    it('GET /api/user/orders/paymentSummary/:userId should reach route (400 on invalid userId, NOT 404)', async () => {
      const res = await fetch(`${baseUrl}/api/user/orders/paymentSummary/invalid-id`);
      assert.strictEqual(res.status, 400);
      const data = await res.json();
      assert.strictEqual(data.success, false);
      assert.strictEqual(data.message, 'Valid userId is required');
    });

    it('GET /api/user/payment/paymentHistory/:userId should reach alias route (400 on invalid userId, NOT 404)', async () => {
      const res = await fetch(`${baseUrl}/api/user/payment/paymentHistory/invalid-id`);
      assert.strictEqual(res.status, 400);
      const data = await res.json();
      assert.strictEqual(data.success, false);
    });

    it('GET /api/user/payment/paymentSummary/:userId should reach alias route (400 on invalid userId, NOT 404)', async () => {
      const res = await fetch(`${baseUrl}/api/user/payment/paymentSummary/invalid-id`);
      assert.strictEqual(res.status, 400);
      const data = await res.json();
      assert.strictEqual(data.success, false);
    });

    it('GET /api/user/products/getProducts/invalid-id should validate userId format (400, NOT 404)', async () => {
      const res = await fetch(`${baseUrl}/api/user/products/getProducts/invalid-id?page=1&limit=10&search=filter`);
      assert.strictEqual(res.status, 400);
      const data = await res.json();
      assert.strictEqual(data.success, false);
      assert.strictEqual(data.message, 'Invalid userId format');
    });

    it('POST /api/admin/supplierOrder/create should reach supplier order route (400 on empty body, NOT 404)', async () => {
      const res = await fetch(`${baseUrl}/api/admin/supplierOrder/create`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({})
      });
      assert.strictEqual(res.status, 400);
      const data = await res.json();
      assert.strictEqual(data.success, false);
    });
  });

  describe('Admin Routes Integration', () => {
    it('POST /api/admin/login should reach admin route (400 on empty body, NOT 404)', async () => {
      const res = await fetch(`${baseUrl}/api/admin/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({})
      });
      assert.strictEqual(res.status, 400);
      const data = await res.json();
      assert.strictEqual(data.success, false);
    });

    it('POST /api/admin/customerCategory/addCustomerCategory should reach category route (400 on empty body, NOT 404)', async () => {
      const res = await fetch(`${baseUrl}/api/admin/customerCategory/addCustomerCategory`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({})
      });
      assert.strictEqual(res.status, 400);
      const data = await res.json();
      assert.strictEqual(data.success, false);
    });

    it('POST /api/admin/supplier/createSupplier should reach supplier route (400 on empty body, NOT 404)', async () => {
      const res = await fetch(`${baseUrl}/api/admin/supplier/createSupplier`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({})
      });
      assert.strictEqual(res.status, 400);
      const data = await res.json();
      assert.strictEqual(data.success, false);
    });
  });

  describe('Common Routes Integration', () => {
    it('POST /api/admin/banner/addBanner should reach banner route (400 on empty body, NOT 404)', async () => {
      const res = await fetch(`${baseUrl}/api/admin/banner/addBanner`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({})
      });
      assert.strictEqual(res.status, 400);
      const data = await res.json();
      assert.strictEqual(data.success, false);
    });

    it('POST /api/admin/notification/send should reach notification route (400 on empty body, NOT 404)', async () => {
      const res = await fetch(`${baseUrl}/api/admin/notification/send`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({})
      });
      assert.strictEqual(res.status, 400);
      const data = await res.json();
      assert.strictEqual(data.success, false);
    });
  });

  describe('Sales Executive Routes Integration', () => {
    it('POST /api/admin/salesExecutive/create should reach route (400 on empty body, NOT 404)', async () => {
      const res = await fetch(`${baseUrl}/api/admin/salesExecutive/create`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({})
      });
      assert.strictEqual(res.status, 400);
      const data = await res.json();
      assert.strictEqual(data.success, false);
      assert.strictEqual(data.message, 'Executive Name is required');
    });

    it('GET /api/admin/salesExecutive/getAll should reach route (200, NOT 404)', async () => {
      const res = await fetch(`${baseUrl}/api/admin/salesExecutive/getAll`);
      assert.strictEqual(res.status, 200);
      const data = await res.json();
      assert.strictEqual(data.success, true);
      assert.ok(Array.isArray(data.data));
    });

    it('GET /api/sales/executive/getAll should reach route alias (200, NOT 404)', async () => {
      const res = await fetch(`${baseUrl}/api/sales/executive/getAll`);
      assert.strictEqual(res.status, 200);
      const data = await res.json();
      assert.strictEqual(data.success, true);
      assert.ok(Array.isArray(data.data));
    });

    it('PUT /api/sales/account/change-password should require token (401, NOT 404)', async () => {
      const res = await fetch(`${baseUrl}/api/sales/account/change-password`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({}),
      });
      assert.strictEqual(res.status, 401);
      const data = await res.json();
      assert.strictEqual(data.success, false);
      assert.ok(data.message.includes('No authentication token provided'));
    });

    it('PUT /api/sales/account/update-profile should reject unauthenticated request with 401', async () => {
      const res = await fetch(`${baseUrl}/api/sales/account/update-profile`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({}),
      });
      assert.strictEqual(res.status, 401);
    });

    it('GET /api/sales/dashboard should reach route and require token (401, NOT 404)', async () => {
      const res = await fetch(`${baseUrl}/api/sales/dashboard`);
      assert.strictEqual(res.status, 401);
      const data = await res.json();
      assert.strictEqual(data.success, false);
      assert.ok(data.message.includes('No authentication token provided'));
    });

    it('GET /api/sales/dashboard/customers-outstanding should reach route and require token (401, NOT 404)', async () => {
      const res = await fetch(`${baseUrl}/api/sales/dashboard/customers-outstanding`);
      assert.strictEqual(res.status, 401);
      const data = await res.json();
      assert.strictEqual(data.success, false);
    });

    it('GET /api/sales/dashboard/customers should reach route and require token (401, NOT 404)', async () => {
      const res = await fetch(`${baseUrl}/api/sales/dashboard/customers`);
      assert.strictEqual(res.status, 401);
      const data = await res.json();
      assert.strictEqual(data.success, false);
    });

    it('GET /api/sales/dashboard/orders should reach route and require token (401, NOT 404)', async () => {
      const res = await fetch(`${baseUrl}/api/sales/dashboard/orders`);
      assert.strictEqual(res.status, 401);
      const data = await res.json();
      assert.strictEqual(data.success, false);
    });

    it('GET /api/sales/customers should reach alias route and require token (401, NOT 404)', async () => {
      const res = await fetch(`${baseUrl}/api/sales/customers`);
      assert.strictEqual(res.status, 401);
    });

    it('GET /api/sales/orders should reach alias route and require token (401, NOT 404)', async () => {
      const res = await fetch(`${baseUrl}/api/sales/orders`);
      assert.strictEqual(res.status, 401);
    });

    it('GET /api/sales/orders/form/customers should reach route and require token (401, NOT 404)', async () => {
      const res = await fetch(`${baseUrl}/api/sales/orders/form/customers`);
      assert.strictEqual(res.status, 401);
    });

    it('GET /api/sales/orders/form/categories should reach route and require token (401, NOT 404)', async () => {
      const res = await fetch(`${baseUrl}/api/sales/orders/form/categories`);
      assert.strictEqual(res.status, 401);
    });

    it('GET /api/sales/orders/form/products should reach route and require token (401, NOT 404)', async () => {
      const res = await fetch(`${baseUrl}/api/sales/orders/form/products`);
      assert.strictEqual(res.status, 401);
    });

    it('POST /api/sales/orders/create should reach route and require token (401, NOT 404)', async () => {
      const res = await fetch(`${baseUrl}/api/sales/orders/create`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({}),
      });
      assert.strictEqual(res.status, 401);
    });

    it('GET /api/sales/orders/details/ODN000000001 should reach route and require token (401, NOT 404)', async () => {
      const res = await fetch(`${baseUrl}/api/sales/orders/details/ODN000000001`);
      assert.strictEqual(res.status, 401);
    });

    it('GET /api/sales/customers/customer-types should reach route and require token (401, NOT 404)', async () => {
      const res = await fetch(`${baseUrl}/api/sales/customers/customer-types`);
      assert.strictEqual(res.status, 401);
    });

    it('POST /api/sales/customers/send-otp should reach route and require token (401, NOT 404)', async () => {
      const res = await fetch(`${baseUrl}/api/sales/customers/send-otp`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({}),
      });
      assert.strictEqual(res.status, 401);
    });

    it('POST /api/sales/customers/verify-otp should reach route and require token (401, NOT 404)', async () => {
      const res = await fetch(`${baseUrl}/api/sales/customers/verify-otp`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({}),
      });
      assert.strictEqual(res.status, 401);
    });

    it('POST /api/sales/customers/create should reach route and require token (401, NOT 404)', async () => {
      const res = await fetch(`${baseUrl}/api/sales/customers/create`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({}),
      });
      assert.strictEqual(res.status, 401);
    });

    it('GET /api/sales/customers/details/test-id should reach route and require token (401, NOT 404)', async () => {
      const res = await fetch(`${baseUrl}/api/sales/customers/details/test-id`);
      assert.strictEqual(res.status, 401);
    });

    it('PUT /api/sales/customers/update/test-id should reach route and require token (401, NOT 404)', async () => {
      const res = await fetch(`${baseUrl}/api/sales/customers/update/test-id`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({}),
      });
      assert.strictEqual(res.status, 401);
    });
  });

  describe('Sales Payment & Admin Approval Routes Integration', () => {
    it('GET /api/sales/payments should reach route and require executive token (401, NOT 404)', async () => {
      const res = await fetch(`${baseUrl}/api/sales/payments`);
      assert.strictEqual(res.status, 401);
      const data = await res.json();
      assert.strictEqual(data.success, false);
      assert.ok(data.message.includes('No authentication token provided'));
    });

    it('GET /api/sales/payments/customer-summary/68486ce20cfe118e178186c1 should reach route and require executive token (401, NOT 404)', async () => {
      const res = await fetch(`${baseUrl}/api/sales/payments/customer-summary/68486ce20cfe118e178186c1`);
      assert.strictEqual(res.status, 401);
    });

    it('POST /api/sales/payments/create should reach route and require executive token (401, NOT 404)', async () => {
      const res = await fetch(`${baseUrl}/api/sales/payments/create`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({}),
      });
      assert.strictEqual(res.status, 401);
    });

    it('GET /api/sales/payments/details/test-id should reach route and require executive token (401, NOT 404)', async () => {
      const res = await fetch(`${baseUrl}/api/sales/payments/details/test-id`);
      assert.strictEqual(res.status, 401);
    });

    it('PUT /api/admin/orders/payments/approve/invalid_id should reach admin route and return 400 (NOT 404)', async () => {
      const res = await fetch(`${baseUrl}/api/admin/orders/payments/approve/invalid_id`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({}),
      });
      assert.strictEqual(res.status, 400);
      const data = await res.json();
      assert.strictEqual(data.success, false);
      assert.ok(data.message.toLowerCase().includes('paymentid'));
    });

    it('PUT /api/admin/orders/payments/reject/invalid_id should reach admin route and return 400 (NOT 404)', async () => {
      const res = await fetch(`${baseUrl}/api/admin/orders/payments/reject/invalid_id`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ rejectionReason: 'Test reason' }),
      });
      assert.strictEqual(res.status, 400);
      const data = await res.json();
      assert.strictEqual(data.success, false);
      assert.ok(data.message.toLowerCase().includes('paymentid'));
    });
  });

  describe('Admin Inventory Management Routes Integration', () => {
    it('GET /api/admin/inventory should return 200 with inventory table pagination', async () => {
      const res = await fetch(`${baseUrl}/api/admin/inventory?page=1&limit=10`);
      assert.strictEqual(res.status, 200);
      const data = await res.json();
      assert.strictEqual(data.success, true);
      assert.ok(Array.isArray(data.data));
      assert.ok(data.pagination);
    });

    it('POST /api/admin/inventory/adjust should validate input and return 400 on empty body', async () => {
      const res = await fetch(`${baseUrl}/api/admin/inventory/adjust`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({}),
      });
      assert.strictEqual(res.status, 400);
      const data = await res.json();
      assert.strictEqual(data.success, false);
      assert.ok(data.message.includes('productId is required'));
    });

    it('GET /api/admin/inventory/configurations should return 200 with cards list', async () => {
      const res = await fetch(`${baseUrl}/api/admin/inventory/configurations?page=1&limit=12`);
      assert.strictEqual(res.status, 200);
      const data = await res.json();
      assert.strictEqual(data.success, true);
      assert.ok(Array.isArray(data.data));
    });

    it('POST /api/admin/inventory/configurations should return 400 on empty body', async () => {
      const res = await fetch(`${baseUrl}/api/admin/inventory/configurations`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({}),
      });
      assert.strictEqual(res.status, 400);
      const data = await res.json();
      assert.strictEqual(data.success, false);
      assert.ok(data.message.includes('productId is required'));
    });

    it('PUT /api/admin/inventory/configurations/invalid-id should return 400', async () => {
      const res = await fetch(`${baseUrl}/api/admin/inventory/configurations/invalid-id`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ minSafetyStock: 10 }),
      });
      assert.strictEqual(res.status, 400);
      const data = await res.json();
      assert.strictEqual(data.success, false);
    });

    it('DELETE /api/admin/inventory/configurations/invalid-id should return 400', async () => {
      const res = await fetch(`${baseUrl}/api/admin/inventory/configurations/invalid-id`, {
        method: 'DELETE',
      });
      assert.strictEqual(res.status, 400);
      const data = await res.json();
      assert.strictEqual(data.success, false);
    });

    it('GET /api/admin/inventory/form/categories should return 200 with categories list', async () => {
      const res = await fetch(`${baseUrl}/api/admin/inventory/form/categories`);
      assert.strictEqual(res.status, 200);
      const data = await res.json();
      assert.strictEqual(data.success, true);
      assert.ok(Array.isArray(data.data));
    });

    it('GET /api/admin/inventory/form/products should return 200 with products list', async () => {
      const res = await fetch(`${baseUrl}/api/admin/inventory/form/products`);
      assert.strictEqual(res.status, 200);
      const data = await res.json();
      assert.strictEqual(data.success, true);
      assert.ok(Array.isArray(data.data));
    });

    it('GET /api/admin/inventory/logs should return 200 with audit logs list', async () => {
      const res = await fetch(`${baseUrl}/api/admin/inventory/logs?page=1&limit=10`);
      assert.strictEqual(res.status, 200);
      const data = await res.json();
      assert.strictEqual(data.success, true);
      assert.ok(Array.isArray(data.data));
    });
  });

  describe('Sales Customer Visit Routes Integration', () => {
    it('POST /api/sales/visits/add should reach route and require executive token (401, NOT 404)', async () => {
      const res = await fetch(`${baseUrl}/api/sales/visits/add`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({}),
      });
      assert.strictEqual(res.status, 401);
    });

    it('GET /api/sales/visits/my-visits should reach route and require executive token (401, NOT 404)', async () => {
      const res = await fetch(`${baseUrl}/api/sales/visits/my-visits`);
      assert.strictEqual(res.status, 401);
    });

    it('GET /api/sales/visits/form/customers should reach route and require executive token (401, NOT 404)', async () => {
      const res = await fetch(`${baseUrl}/api/sales/visits/form/customers`);
      assert.strictEqual(res.status, 401);
    });

    it('GET /api/sales/visits/details/invalid-id should reach route and require executive token (401, NOT 404)', async () => {
      const res = await fetch(`${baseUrl}/api/sales/visits/details/invalid-id`);
      assert.strictEqual(res.status, 401);
    });
  });

  describe('Admin Sales Route History Routes Integration', () => {
    it('GET /api/admin/salesExecutive/tracking/route-history/executives should reach route (200 or 500, NOT 404)', async () => {
      const res = await fetch(`${baseUrl}/api/admin/salesExecutive/tracking/route-history/executives`);
      assert.notStrictEqual(res.status, 404);
    });

    it('GET /api/admin/salesExecutive/tracking/route-history should reach route with 400 on bad id (NOT 404)', async () => {
      const res = await fetch(`${baseUrl}/api/admin/salesExecutive/tracking/route-history?salesExecutiveId=invalid-id`);
      assert.strictEqual(res.status, 400);
      const data = await res.json();
      assert.strictEqual(data.success, false);
      assert.ok(data.message.includes("Invalid salesExecutiveId format"));
    });
  });
});


