const { describe, it, before, after, afterEach } = require("node:test");
const assert = require("node:assert/strict");
const http = require("http");
const crypto = require("crypto");
const mongoose = require("mongoose");

process.env.NODE_ENV = "test";

const { app } = require("../../index");
const User = require("../../models/userModel");
const KYC = require("../../models/kycModel");
const CustomerBrand = require("../../models/customerBrandModel");
const Product = require("../../models/productModel");
const CustomerCategory = require("../../models/customerCategoryModel");

describe("Customer App Token Auth — Express Route Integration Tests", () => {
  let server;
  let baseUrl;
  const restores = [];

  const stub = (obj, prop, impl) => {
    const orig = obj[prop];
    obj[prop] = impl;
    restores.push(() => {
      obj[prop] = orig;
    });
  };

  before(async () => {
    await new Promise((resolve) => {
      server = http.createServer(app);
      server.listen(0, "127.0.0.1", () => {
        const addr = server.address();
        baseUrl = `http://127.0.0.1:${addr.port}`;
        resolve();
      });
    });
  });

  after(async () => {
    if (server) {
      await new Promise((resolve) => server.close(resolve));
    }
  });

  afterEach(() => {
    while (restores.length > 0) {
      restores.pop()();
    }
  });

  it("blocks unauthenticated requests across protected /api/user/* endpoints with 401 TOKEN_MISSING", async () => {
    const protectedEndpoints = [
      { method: "GET", path: "/api/user/check-status" },
      { method: "GET", path: "/api/user/kyc-status" },
      { method: "POST", path: "/api/user/logout" },
      { method: "GET", path: "/api/user/getUserById/684541b8b25c0fd4c999bf88" },
      { method: "GET", path: "/api/user/orders/orderHistory/684541b8b25c0fd4c999bf88" },
      { method: "GET", path: "/api/user/orders/paymentHistory/684541b8b25c0fd4c999bf88" },
      { method: "GET", path: "/api/user/payment/paymentSummary/684541b8b25c0fd4c999bf88" },
      { method: "GET", path: "/api/user/products/getAllProducts" },
      { method: "GET", path: "/api/user/categories/getAllCategory" },
      { method: "GET", path: "/api/user/brands/getAllBrand" },
      { method: "GET", path: "/api/user/catalog/brands" },
      { method: "GET", path: "/api/user/cart/684541b8b25c0fd4c999bf88" },
    ];

    for (const ep of protectedEndpoints) {
      const resp = await fetch(`${baseUrl}${ep.path}`, { method: ep.method });
      const data = await resp.json();
      assert.equal(resp.status, 401, `Expected 401 on ${ep.method} ${ep.path}, got ${resp.status}`);
      assert.equal(data.success, false);
      assert.equal(data.code, "TOKEN_MISSING");
    }
  });

  it("keeps /api/public/catalog/* accessible without customer token", async () => {
    const chain = {
      sort: () => chain,
      skip: () => chain,
      limit: () => chain,
      lean: async () => [{ _id: new mongoose.Types.ObjectId(), name: "Castrol" }],
    };
    stub(CustomerBrand, "find", () => chain);
    stub(CustomerBrand, "countDocuments", async () => 1);
    stub(Product, "aggregate", async () => []);
    stub(CustomerCategory, "aggregate", async () => []);

    const resp = await fetch(`${baseUrl}/api/public/catalog/brands`);
    assert.equal(resp.status, 200);
  });

  it("completes full end-to-end flow: Login -> Check KYC Status -> Refresh Token -> Logout -> Admin Block", async () => {
    const userObjId = new mongoose.Types.ObjectId();
    const userState = {
      _id: userObjId,
      userId: "9988776655",
      fullName: "Test Auto Corp",
      mpin: "4321",
      isBlock: false,
      isKycSubmitted: true,
      tokenVersion: 0,
      refreshToken: null,
      toObject() {
        return {
          _id: this._id,
          userId: this.userId,
          fullName: this.fullName,
          isBlock: this.isBlock,
        };
      },
      async save() {
        return this;
      },
    };
    let kycState = { status: "pending" };

    stub(User, "findOne", async () => userState);
    stub(User, "findById", () => ({
      select: async () => ({ ...userState }),
      lean: async () => ({ ...userState }),
      then: (resolve, reject) => Promise.resolve(userState).then(resolve, reject),
    }));
    stub(User, "updateOne", async (_q, update) => {
      if (update.$set && "refreshToken" in update.$set) {
        userState.refreshToken = update.$set.refreshToken;
      }
      if (update.$inc && update.$inc.tokenVersion) {
        userState.tokenVersion += update.$inc.tokenVersion;
      }
      return { acknowledged: true };
    });
    stub(KYC, "findOne", async () => kycState);

    // 1. Login (no token needed) -> receives yearly token & refreshToken
    const loginResp = await fetch(`${baseUrl}/api/user/login`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ userId: "9988776655", mpin: "4321" }),
    });
    const loginBody = await loginResp.json();
    assert.equal(loginResp.status, 200);
    assert.equal(loginBody.success, true);
    assert.equal(loginBody.kycStatus, "pending");
    assert.equal(loginBody.canAccessApp, false);
    assert.ok(loginBody.token);
    assert.ok(loginBody.refreshToken);

    // 2. Check status with access token while KYC is pending
    const statusPendingResp = await fetch(`${baseUrl}/api/user/check-status`, {
      headers: { Authorization: `Bearer ${loginBody.token}` },
    });
    const statusPendingBody = await statusPendingResp.json();
    assert.equal(statusPendingResp.status, 200);
    assert.equal(statusPendingBody.kycStatus, "pending");
    assert.equal(statusPendingBody.canAccessApp, false);

    // 3. Admin approves KYC -> check-status returns approved
    kycState = { status: "approved" };
    const statusApprovedResp = await fetch(`${baseUrl}/api/user/check-status`, {
      headers: { Authorization: `Bearer ${loginBody.token}` },
    });
    const statusApprovedBody = await statusApprovedResp.json();
    assert.equal(statusApprovedResp.status, 200);
    assert.equal(statusApprovedBody.kycStatus, "approved");
    assert.equal(statusApprovedBody.canAccessApp, true);

    // 4. Refresh token issues fresh tokens
    userState.refreshToken = crypto
      .createHash("sha256")
      .update(loginBody.refreshToken)
      .digest("hex");
    const refreshResp = await fetch(`${baseUrl}/api/user/refresh-token`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ refreshToken: loginBody.refreshToken }),
    });
    const refreshBody = await refreshResp.json();
    assert.equal(refreshResp.status, 200);
    assert.equal(refreshBody.success, true);
    assert.ok(refreshBody.token);
    assert.notEqual(refreshBody.refreshToken, loginBody.refreshToken);

    // 4b. ?token= query param auth also works (for WebView / direct PDF view links)
    const queryAuthResp = await fetch(
      `${baseUrl}/api/user/check-status?token=${encodeURIComponent(refreshBody.token)}`
    );
    assert.equal(queryAuthResp.status, 200);

    // 5. Logout revokes session -> old token rejected with 401 SESSION_REVOKED
    const logoutResp = await fetch(`${baseUrl}/api/user/logout`, {
      method: "POST",
      headers: { Authorization: `Bearer ${refreshBody.token}` },
    });
    assert.equal(logoutResp.status, 200);

    const postLogoutCheck = await fetch(`${baseUrl}/api/user/check-status`, {
      headers: { Authorization: `Bearer ${refreshBody.token}` },
    });
    const postLogoutBody = await postLogoutCheck.json();
    assert.equal(postLogoutCheck.status, 401);
    assert.equal(postLogoutBody.code, "SESSION_REVOKED");

    // 6. Re-login, then Admin blocks user -> subsequent API call fails with 403 ACCOUNT_BLOCKED
    const reloginResp = await fetch(`${baseUrl}/api/user/login`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ userId: "9988776655", mpin: "4321" }),
    });
    const reloginBody = await reloginResp.json();
    assert.equal(reloginResp.status, 200);

    const blockResp = await fetch(
      `${baseUrl}/api/admin/users/blockUnblock/${userObjId.toString()}`,
      { method: "PUT" }
    );
    const blockBody = await blockResp.json();
    assert.equal(blockResp.status, 200);
    assert.equal(blockBody.isBlock, true);

    const blockedApiResp = await fetch(`${baseUrl}/api/user/check-status`, {
      headers: { Authorization: `Bearer ${reloginBody.token}` },
    });
    const blockedApiBody = await blockedApiResp.json();
    // tokenVersion incremented on block -> either 401 SESSION_REVOKED or 403 ACCOUNT_BLOCKED logs user out
    assert.ok(blockedApiResp.status === 401 || blockedApiResp.status === 403);
    assert.equal(blockedApiBody.success, false);
  });

  it("supports token-only parameterless Customer App routes without requiring :userId in URL path", async () => {
    const userObjId = new mongoose.Types.ObjectId();
    const userState = {
      _id: userObjId,
      userId: "8877665544",
      fullName: "Token Only Customer",
      mpin: "1234",
      isBlock: false,
      tokenVersion: 0,
      toObject() {
        return { _id: this._id, userId: this.userId, fullName: this.fullName, isBlock: false };
      },
    };

    const chainUser = {
      select: async () => userState,
      lean: async () => userState,
      populate: () => chainUser,
      then: (resolve, reject) => Promise.resolve(userState).then(resolve, reject),
    };
    stub(User, "findOne", () => chainUser);
    stub(User, "findById", () => chainUser);
    stub(User, "updateOne", async () => ({ acknowledged: true }));
    stub(KYC, "findOne", async () => ({ status: "approved" }));
    const emptyArrChain = {
      sort: () => emptyArrChain,
      select: () => emptyArrChain,
      lean: async () => [],
      then: (resolve, reject) => Promise.resolve([]).then(resolve, reject),
    };
    const DummyOrder = require("../../models/dummyOrder");
    const Order = require("../../models/orderModel");
    const Payment = require("../../models/paymentModel");
    const Cart = require("../../models/cartModel");
    const Referral = require("../../models/referralModel");
    stub(DummyOrder, "find", () => emptyArrChain);
    stub(Order, "find", () => emptyArrChain);
    stub(Payment, "find", () => emptyArrChain);
    stub(Cart, "findOne", () => ({
      populate: async () => null,
      then: (resolve, reject) => Promise.resolve(null).then(resolve, reject),
    }));
    stub(Referral, "findOne", async () => null);

    const loginResp = await fetch(`${baseUrl}/api/user/login`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ userId: "8877665544", mpin: "1234" }),
    });
    const { token } = await loginResp.json();
    assert.ok(token);

    // Parameterless routes must NOT return 401 or 404 (token auto-resolves userId!)
    const parameterlessPaths = [
      "/api/user/getUserById",
      "/api/user/profile",
      "/api/user/orders/orderHistory",
      "/api/user/orders/paymentHistory",
      "/api/user/payment/paymentSummary",
      "/api/user/orders/getAllPaymentSlips",
      "/api/user/cart",
      "/api/user/referAndEarn/redeem-status",
    ];

    for (const p of parameterlessPaths) {
      const r = await fetch(`${baseUrl}${p}`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      assert.notEqual(r.status, 401, `Unexpected 401 on ${p}`);
      assert.notEqual(r.status, 404, `Route not found (404) on ${p}`);
    }

    // Spoofed :userId in URL path must be overridden by authenticated token's _id (Option 2 IDOR lock)
    const spoofedOtherId = new mongoose.Types.ObjectId().toString();
    const profileSpoofResp = await fetch(
      `${baseUrl}/api/user/getUserById/${spoofedOtherId}`,
      { headers: { Authorization: `Bearer ${token}` } }
    );
    const profileSpoofBody = await profileSpoofResp.json();
    assert.equal(profileSpoofResp.status, 200);
    assert.equal(profileSpoofBody.data._id, userObjId.toString());
    assert.notEqual(profileSpoofBody.data._id, spoofedOtherId);
  });
});
