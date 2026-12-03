const { describe, it, afterEach } = require("node:test");
const assert = require("node:assert/strict");
const crypto = require("crypto");
const jwt = require("jsonwebtoken");
const mongoose = require("mongoose");

const User = require("../../models/userModel");
const KYC = require("../../models/kycModel");
const Referral = require("../../models/referralModel");
const {
  verifyCustomerToken,
  injectCustomerUserId,
  extractTokenFromRequest,
  getCustomerAccessSecret,
  getCustomerRefreshSecret,
} = require("../../middleware/customerAuth.middleware");
const {
  loginUser,
  refreshCustomerToken,
  checkCustomerStatus,
  logoutCustomer,
  adminUserBlockUnblock,
} = require("../../controllers/customer/customer.controller");
const socketHandlerModule = require("../../utils/socketHandler");

const mockRes = () => {
  const res = {
    statusCode: 200,
    body: null,
    status(code) {
      this.statusCode = code;
      return this;
    },
    json(payload) {
      this.body = payload;
      return this;
    },
  };
  return res;
};

describe("Customer App Token Auth — Unit Tests", () => {
  const restores = [];
  const stub = (obj, prop, impl) => {
    const orig = obj[prop];
    obj[prop] = impl;
    restores.push(() => {
      obj[prop] = orig;
    });
  };

  afterEach(() => {
    while (restores.length > 0) {
      restores.pop()();
    }
  });

  it("extracts token from Authorization Bearer, x-access-token, and query string", () => {
    assert.equal(
      extractTokenFromRequest({ headers: { authorization: "Bearer abc.123.xyz" } }),
      "abc.123.xyz"
    );
    assert.equal(
      extractTokenFromRequest({ headers: { authorization: "Bearer Bearer abc.123" } }),
      "abc.123"
    );
    assert.equal(
      extractTokenFromRequest({ headers: { "x-access-token": "xtok_999" } }),
      "xtok_999"
    );
    assert.equal(
      extractTokenFromRequest({ headers: {}, query: { token: "qtok_777" } }),
      "qtok_777"
    );
    assert.equal(
      extractTokenFromRequest({ headers: { authorization: "Bearer null" } }),
      null
    );
  });

  it("rejects missing, expired, invalid, refresh-typed, wrong-role, revoked, and blocked tokens", async () => {
    const userId = new mongoose.Types.ObjectId();

    // 1. Missing token
    const rMissing = mockRes();
    await verifyCustomerToken({ headers: {}, query: {} }, rMissing, () => {});
    assert.equal(rMissing.statusCode, 401);
    assert.equal(rMissing.body.code, "TOKEN_MISSING");

    // 2. Expired token
    const expiredTok = jwt.sign(
      { id: userId.toString(), role: "customer", tokenType: "access", tokenVersion: 0 },
      getCustomerAccessSecret(),
      { expiresIn: -10 }
    );
    const rExp = mockRes();
    await verifyCustomerToken(
      { headers: { authorization: `Bearer ${expiredTok}` }, query: {} },
      rExp,
      () => {}
    );
    assert.equal(rExp.statusCode, 401);
    assert.equal(rExp.body.code, "TOKEN_EXPIRED");
    assert.equal(rExp.body.expired, true);

    // 3. Invalid token
    const rInv = mockRes();
    await verifyCustomerToken(
      { headers: { authorization: "Bearer invalid.jwt.token" }, query: {} },
      rInv,
      () => {}
    );
    assert.equal(rInv.statusCode, 401);
    assert.equal(rInv.body.code, "TOKEN_INVALID");

    // 4. Refresh token rejected on access middleware
    const refAsAccess = jwt.sign(
      { id: userId.toString(), role: "customer", tokenType: "refresh", tokenVersion: 0 },
      getCustomerAccessSecret(),
      { expiresIn: "365d" }
    );
    const rRef = mockRes();
    await verifyCustomerToken(
      { headers: { authorization: `Bearer ${refAsAccess}` }, query: {} },
      rRef,
      () => {}
    );
    assert.equal(rRef.statusCode, 401);
    assert.equal(rRef.body.code, "TOKEN_INVALID");

    // 5. Wrong role
    const wrongRole = jwt.sign(
      { id: userId.toString(), role: "sales_executive", tokenType: "access", tokenVersion: 0 },
      getCustomerAccessSecret(),
      { expiresIn: "30d" }
    );
    const rRole = mockRes();
    await verifyCustomerToken(
      { headers: { authorization: `Bearer ${wrongRole}` }, query: {} },
      rRole,
      () => {}
    );
    assert.equal(rRole.statusCode, 403);
    assert.equal(rRole.body.code, "FORBIDDEN_ROLE");

    // 5b. Non-ObjectId user id inside JWT must return 401 TOKEN_INVALID (not 500 CastError)
    const badIdTok = jwt.sign(
      { id: "not_an_object_id", role: "customer", tokenType: "access", tokenVersion: 0 },
      getCustomerAccessSecret(),
      { expiresIn: "30d" }
    );
    const rBadId = mockRes();
    await verifyCustomerToken(
      { headers: { authorization: `Bearer ${badIdTok}` }, query: {} },
      rBadId,
      () => {}
    );
    assert.equal(rBadId.statusCode, 401);
    assert.equal(rBadId.body.code, "TOKEN_INVALID");

    // 6. Revoked token (tokenVersion mismatch)
    const validTok = jwt.sign(
      { id: userId.toString(), role: "customer", tokenType: "access", tokenVersion: 0 },
      getCustomerAccessSecret(),
      { expiresIn: "365d" }
    );
    stub(User, "findById", async () => ({
      _id: userId,
      userId: "CUST01",
      isBlock: false,
      tokenVersion: 1,
    }));
    const rRev = mockRes();
    await verifyCustomerToken(
      { headers: { authorization: `Bearer ${validTok}` }, query: {} },
      rRev,
      () => {}
    );
    assert.equal(rRev.statusCode, 401);
    assert.equal(rRev.body.code, "SESSION_REVOKED");

    // 7. Blocked customer
    stub(User, "findById", async () => ({
      _id: userId,
      userId: "CUST01",
      isBlock: true,
      tokenVersion: 0,
    }));
    const rBlock = mockRes();
    await verifyCustomerToken(
      { headers: { authorization: `Bearer ${validTok}` }, query: {} },
      rBlock,
      () => {}
    );
    assert.equal(rBlock.statusCode, 403);
    assert.equal(rBlock.body.code, "ACCOUNT_BLOCKED");
    assert.equal(rBlock.body.isBlocked, true);

    // 8. Valid active customer token
    const activeUser = { _id: userId, userId: "CUST01", isBlock: false, tokenVersion: 0 };
    stub(User, "findById", async () => activeUser);
    let nextCalled = false;
    const reqOk = { headers: { authorization: `Bearer ${validTok}` }, query: {} };
    const rOk = mockRes();
    await verifyCustomerToken(reqOk, rOk, () => {
      nextCalled = true;
    });
    assert.equal(nextCalled, true);
    assert.equal(reqOk.customer, activeUser);
    assert.equal(reqOk.user, activeUser);
  });

  it("issues yearly access & refresh tokens on login and returns KYC pending status", async () => {
    const userId = new mongoose.Types.ObjectId();
    const userDoc = {
      _id: userId,
      userId: "9876543210",
      mpin: "1234",
      isBlock: false,
      tokenVersion: 0,
      toObject() {
        return { _id: this._id, userId: this.userId, isBlock: this.isBlock };
      },
    };

    stub(User, "findOne", async () => userDoc);
    let storedHash = null;
    stub(User, "updateOne", async (_q, update) => {
      storedHash = update.$set.refreshToken;
      return { acknowledged: true };
    });
    stub(KYC, "findOne", async () => ({ status: "pending", aadhaarNumber: "123412341234" }));

    const res = mockRes();
    await loginUser({ body: { userId: "9876543210", mpin: "1234" } }, res);

    assert.equal(res.statusCode, 200);
    assert.equal(res.body.success, true);
    assert.ok(res.body.token);
    assert.equal(res.body.accessToken, res.body.token);
    assert.ok(res.body.refreshToken);
    assert.equal(res.body.expiresIn, "365d");
    assert.equal(res.body.status, "pending");
    assert.equal(res.body.kycStatus, "pending");
    assert.equal(res.body.canAccessApp, false);

    // Verify JWT expiry is ~365 days
    const decoded = jwt.verify(res.body.token, getCustomerAccessSecret());
    const ttlDays = Math.round((decoded.exp - decoded.iat) / 86400);
    assert.equal(ttlDays, 365);

    // Stored refresh token is hashed
    const expectedHash = crypto
      .createHash("sha256")
      .update(res.body.refreshToken)
      .digest("hex");
    assert.equal(storedHash, expectedHash);
  });

  it("rotates refresh token via refreshCustomerToken and rejects reused old refresh token", async () => {
    const userId = new mongoose.Types.ObjectId();
    const initialRefresh = jwt.sign(
      { id: userId.toString(), userId: "CUST01", role: "customer", tokenType: "refresh", tokenVersion: 0 },
      getCustomerRefreshSecret(),
      { expiresIn: "365d" }
    );
    const initialHash = crypto.createHash("sha256").update(initialRefresh).digest("hex");

    let currentStoredHash = initialHash;
    stub(User, "findById", () => ({
      select: async () => ({
        _id: userId,
        userId: "CUST01",
        isBlock: false,
        tokenVersion: 0,
        refreshToken: currentStoredHash,
      }),
    }));
    stub(User, "updateOne", async (_q, update) => {
      currentStoredHash = update.$set.refreshToken;
      return { acknowledged: true };
    });

    const res1 = mockRes();
    await refreshCustomerToken({ body: { refreshToken: initialRefresh }, headers: {} }, res1);
    assert.equal(res1.statusCode, 200);
    assert.equal(res1.body.success, true);
    assert.ok(res1.body.token);
    assert.ok(res1.body.refreshToken);
    assert.notEqual(res1.body.refreshToken, initialRefresh);

    const resReuse = mockRes();
    await refreshCustomerToken({ body: { refreshToken: initialRefresh }, headers: {} }, resReuse);
    assert.equal(resReuse.statusCode, 401);
    assert.equal(resReuse.body.code, "REFRESH_TOKEN_REVOKED");
  });

  it("checkCustomerStatus returns live KYC status (pending -> approved) and rejects blocked users", async () => {
    const userId = new mongoose.Types.ObjectId();

    stub(User, "findById", () => ({
      lean: async () => ({
        _id: userId,
        userId: "CUST01",
        fullName: "Sai Motors",
        isBlock: false,
        isKycSubmitted: true,
      }),
    }));
    stub(KYC, "findOne", async () => ({ status: "pending" }));

    const resPending = mockRes();
    await checkCustomerStatus({ customer: { _id: userId } }, resPending);
    assert.equal(resPending.statusCode, 200);
    assert.equal(resPending.body.kycStatus, "pending");
    assert.equal(resPending.body.canAccessApp, false);

    stub(KYC, "findOne", async () => ({ status: "approved" }));
    const resApproved = mockRes();
    await checkCustomerStatus({ customer: { _id: userId } }, resApproved);
    assert.equal(resApproved.statusCode, 200);
    assert.equal(resApproved.body.kycStatus, "approved");
    assert.equal(resApproved.body.canAccessApp, true);
  });

  it("revokes tokens and emits forceLogout socket events when Admin blocks customer", async () => {
    const userId = new mongoose.Types.ObjectId();
    const userDoc = {
      _id: userId,
      userId: "CUST01",
      isBlock: false,
      tokenVersion: 0,
      refreshToken: "some_hash",
      async save() {
        return this;
      },
    };
    stub(User, "findById", async () => userDoc);

    const events = [];
    const mockServer = {
      on() {},
      to(target) {
        return {
          emit(ev, data) {
            events.push({ target, ev, data });
          },
        };
      },
    };
    socketHandlerModule.socketHandler(mockServer);

    const res = mockRes();
    await adminUserBlockUnblock({ params: { userId: userId.toString() } }, res);

    assert.equal(res.statusCode, 200);
    assert.equal(res.body.isBlock, true);
    assert.equal(userDoc.tokenVersion, 1);
    assert.equal(userDoc.refreshToken, null);

    const room = `customer_${userId.toString()}`;
    assert.ok(events.some((e) => e.target === room && e.ev === "account:blocked"));
    assert.ok(events.some((e) => e.target === room && e.ev === "forceLogout"));
    assert.ok(events.some((e) => e.target === room && e.ev === "account:status_changed"));
  });

  it("logoutCustomer increments tokenVersion and clears refreshToken", async () => {
    const userId = new mongoose.Types.ObjectId();
    let capturedUpdate = null;
    stub(User, "updateOne", async (_q, u) => {
      capturedUpdate = u;
      return { acknowledged: true };
    });

    const res = mockRes();
    await logoutCustomer({ customer: { _id: userId } }, res);
    assert.equal(res.statusCode, 200);
    assert.equal(res.body.success, true);
    assert.equal(capturedUpdate.$set.refreshToken, null);
    assert.equal(capturedUpdate.$inc.tokenVersion, 1);
  });

  it("injectCustomerUserId enforces authenticated token ID across params, query, and body (blocks IDOR spoofing)", () => {
    const authId = new mongoose.Types.ObjectId();

    const reqOmitted = { customer: { _id: authId }, params: {}, query: {}, body: {} };
    injectCustomerUserId(reqOmitted, {}, () => {});
    assert.equal(reqOmitted.params.userId, authId.toString());
    assert.equal(reqOmitted.body.userId, authId.toString());

    const reqSpoofed = {
      customer: { _id: authId },
      params: { userId: "spoofed_other_user_id" },
      query: { userId: "spoofed_query", customerId: "spoofed_cust" },
      body: { userId: "spoofed_body" },
    };
    injectCustomerUserId(reqSpoofed, {}, () => {});
    assert.equal(reqSpoofed.params.userId, authId.toString());
    assert.equal(reqSpoofed.query.userId, authId.toString());
    assert.equal(reqSpoofed.query.customerId, authId.toString());
    assert.equal(reqSpoofed.body.userId, authId.toString());
  });
});
