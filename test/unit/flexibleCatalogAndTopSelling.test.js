const { describe, it, afterEach } = require("node:test");
const assert = require("node:assert");
const mongoose = require("mongoose");

const Brand = require("../../models/customerBrandModel");
const Category = require("../../models/customerCategoryModel");
const SubCategory = require("../../models/customerSubCategoryModel");
const Product = require("../../models/productModel");
const User = require("../../models/userModel");
const SupplierOrder = require("../../models/supplierOrderModel");

const brandController = require("../../controllers/admin/customerBrand.controller");
const productController = require("../../controllers/common/product.controller");
const catalogController = require("../../controllers/common/catalog.controller");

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
    lean: () => Promise.resolve(resolvedValue),
    then: (resolve, reject) => Promise.resolve(resolvedValue).then(resolve, reject),
  };
  return chain;
};

describe("Flexible Catalog & Top Selling Unit Tests", () => {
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
      const restore = restores.pop();
      restore();
    }
  });

  describe("Brand optional parent categories", () => {
    it("should allow creating a standalone brand without any categoryIds", async () => {
      stub(Brand, "findOne", () => Promise.resolve(null));
      let savedDoc = null;
      stub(Brand.prototype, "save", async function () {
        savedDoc = this;
        return this;
      });

      const req = { body: { name: "Bosch Standalone" }, file: null };
      const res = createMockRes();

      await brandController.createCustomerBrand(req, res);

      assert.strictEqual(res.statusCode, 201);
      assert.strictEqual(res.body.success, true);
      assert.strictEqual(savedDoc.name, "Bosch Standalone");
      assert.strictEqual(Array.isArray(savedDoc.categoryIds), true);
      assert.strictEqual(savedDoc.categoryIds.length, 0);
      assert.strictEqual(savedDoc.categoryId, null);
    });

    it("should clear parent categories when editing brand with clearCategories=true", async () => {
      const brandId = new mongoose.Types.ObjectId();
      const catId = new mongoose.Types.ObjectId();
      let savedDoc = null;

      const existingBrand = {
        _id: brandId,
        name: "Bosch",
        categoryId: catId,
        categoryName: "Engine Parts",
        categoryIds: [catId],
        categories: [{ categoryId: catId, categoryName: "Engine Parts" }],
        save: async function () {
          savedDoc = { ...this };
          return this;
        },
      };

      stub(Brand, "findById", () => Promise.resolve(existingBrand));
      stub(Brand, "findOne", () => Promise.resolve(null));

      const req = {
        params: { id: brandId.toString() },
        body: { name: "Bosch", clearCategories: "true", categoryIds: "[]" },
        file: null,
      };
      const res = createMockRes();

      await brandController.updateCustomerBrand(req, res);

      assert.strictEqual(res.statusCode, 200);
      assert.strictEqual(res.body.success, true);
      assert.deepStrictEqual(savedDoc.categoryIds, []);
      assert.deepStrictEqual(savedDoc.categories, []);
      assert.strictEqual(savedDoc.categoryId, null);
      assert.strictEqual(savedDoc.categoryName, "");
    });
  });

  describe("Product optional category/subCategory & Top Selling toggle", () => {
    it("should allow adding a product without category or subCategory and respect isTopSelling", async () => {
      stub(Brand, "findOne", () =>
        makeChainableQuery({ _id: new mongoose.Types.ObjectId(), name: "SKF" })
      );
      stub(SupplierOrder, "find", () => makeChainableQuery([]));
      stub(Product.prototype, "save", async function () {
        return this;
      });

      const req = {
        body: {
          name: "SKF Direct Bearing",
          brand: "SKF",
          retailerTaxInvoicePrice: 1200,
          wholesalerTaxInvoicePrice: 1000,
          isTopSelling: "true",
        },
        files: [],
      };
      const res = createMockRes();

      await productController.addProduct(req, res);

      assert.strictEqual(res.statusCode, 201);
      assert.strictEqual(res.body.success, true);
      assert.strictEqual(res.body.data.category, null);
      assert.strictEqual(res.body.data.subCategory, null);
      assert.strictEqual(res.body.data.isTopSelling, true);
    });

    it("should toggle isTopSelling via toggleTopSellingProduct", async () => {
      const pid = new mongoose.Types.ObjectId();
      const doc = {
        _id: pid,
        name: "Clutch Plate",
        isTopSelling: false,
        save: async function () {
          return this;
        },
      };
      stub(Product, "findById", () => Promise.resolve(doc));

      const req = { params: { id: pid.toString() }, body: {} };
      const res = createMockRes();

      await productController.toggleTopSellingProduct(req, res);

      assert.strictEqual(res.statusCode, 200);
      assert.strictEqual(res.body.success, true);
      assert.strictEqual(res.body.isTopSelling, true);
      assert.strictEqual(doc.isTopSelling, true);
    });
  });

  describe("getAllProducts / getProducts Top Selling filtering", () => {
    const hasTopSellingClause = (match) => {
      if (!match) return false;
      if (match.isTopSelling === true) return true;
      if (Array.isArray(match.$and)) {
        return match.$and.some((part) => part && part.isTopSelling === true);
      }
      return false;
    };

    it("should NOT force isTopSelling:true when req.topSellingOnlyDefault is true (returns all visible products)", async () => {
      let capturedCountMatch = null;
      let capturedAggMatch = null;
      stub(Product, "countDocuments", (filter) => {
        capturedCountMatch = filter;
        return Promise.resolve(0);
      });
      stub(Product, "aggregate", (pipeline) => {
        capturedAggMatch = pipeline[0]?.$match;
        return Promise.resolve([]);
      });
      stub(User, "findById", () => makeChainableQuery({ _id: "684541b8b25c0fd4c999bf88", customerType: "retailer" }));

      const req = {
        params: { userId: "684541b8b25c0fd4c999bf88" },
        query: { page: 1, limit: 12 },
        topSellingOnlyDefault: true,
      };
      const res = createMockRes();

      await productController.getProducts(req, res);

      assert.strictEqual(res.statusCode, 200);
      assert.strictEqual(hasTopSellingClause(capturedCountMatch), false);
      assert.strictEqual(hasTopSellingClause(capturedAggMatch), false);
    });

    it("should NOT force isTopSelling:true by default in getProducts when no taxonomy/search filter is given", async () => {
      let capturedCountMatch = null;
      stub(Product, "countDocuments", (filter) => {
        capturedCountMatch = filter;
        return Promise.resolve(0);
      });
      stub(Product, "aggregate", () => Promise.resolve([]));

      const req = { params: {}, query: { page: 1, limit: 12 } };
      const res = createMockRes();

      await productController.getProducts(req, res);

      assert.strictEqual(res.statusCode, 200);
      assert.strictEqual(hasTopSellingClause(capturedCountMatch), false);
    });

    it("should NOT force isTopSelling:true when browsing a specific brandId in getProducts", async () => {
      let capturedCountMatch = null;
      stub(Product, "countDocuments", (filter) => {
        capturedCountMatch = filter;
        return Promise.resolve(0);
      });
      stub(Product, "aggregate", () => Promise.resolve([]));

      const brandId = new mongoose.Types.ObjectId().toString();
      const req = { params: {}, query: { page: 1, limit: 12, brandId } };
      const res = createMockRes();

      await productController.getProducts(req, res);

      assert.strictEqual(res.statusCode, 200);
      assert.strictEqual(hasTopSellingClause(capturedCountMatch), false);
    });
  });

  describe("Catalog flexible drill-down (Categories, SubCategories & Direct Products)", () => {
    it("should return mixed categories and directProducts when a brand has both", async () => {
      const brandId = new mongoose.Types.ObjectId();
      const catId = new mongoose.Types.ObjectId();

      stub(Brand, "findById", () =>
        makeChainableQuery({ _id: brandId, name: "Bosch", categoryIds: [catId] })
      );
      stub(Product, "distinct", (field) => {
        if (field === "categoryId") return Promise.resolve([catId]);
        return Promise.resolve([]);
      });
      stub(Category, "find", () =>
        makeChainableQuery([{ _id: catId, name: "Filters", image: null, createdAt: new Date() }])
      );
      stub(Category, "countDocuments", () => Promise.resolve(1));
      stub(Product, "find", () =>
        makeChainableQuery([
          {
            _id: new mongoose.Types.ObjectId(),
            name: "Bosch Spark Plug Direct",
            brand: "Bosch",
            brandId,
            category: null,
            categoryId: null,
            retailerTaxInvoicePrice: 100,
            retailerTaxInvoiceAmount: 118,
            price: 100,
            isTopSelling: true,
          },
        ])
      );
      stub(Product, "countDocuments", () => Promise.resolve(1));
      stub(Product, "aggregate", () => Promise.resolve([{ byId: [], byName: [] }]));
      stub(SubCategory, "aggregate", () => Promise.resolve([{ byId: [], byName: [] }]));

      const req = { query: { brandId: brandId.toString() } };
      const res = createMockRes();

      await catalogController.getPublicCategories(req, res);

      assert.strictEqual(res.statusCode, 200);
      assert.strictEqual(res.body.success, true);
      assert.strictEqual(res.body.displayMode, "mixed");
      assert.strictEqual(res.body.hasCategories, true);
      assert.strictEqual(res.body.hasDirectProducts, true);
      assert.strictEqual(res.body.categories.length, 1);
      assert.strictEqual(res.body.directProducts.length, 1);
      assert.strictEqual(res.body.directProducts[0].name, "Bosch Spark Plug Direct");
      assert.strictEqual(res.body.directProducts[0].isTopSelling, true);
    });

    it("should return products_only when a category has no subcategories but has direct products", async () => {
      const catId = new mongoose.Types.ObjectId();
      stub(Category, "findById", () => makeChainableQuery({ _id: catId, name: "Engine Oil" }));
      stub(SubCategory, "find", () => makeChainableQuery([]));
      stub(SubCategory, "countDocuments", () => Promise.resolve(0));
      stub(Product, "aggregate", () => Promise.resolve([{ byId: [], byName: [] }]));
      stub(Product, "find", () =>
        makeChainableQuery([
          {
            _id: new mongoose.Types.ObjectId(),
            name: "Synthetic 5W-30 Oil",
            category: "Engine Oil",
            categoryId: catId,
            subCategory: null,
            subCategoryId: null,
            price: 500,
            retailerTaxInvoicePrice: 500,
            retailerTaxInvoiceAmount: 590,
          },
        ])
      );
      stub(Product, "countDocuments", () => Promise.resolve(1));

      const req = { query: { categoryId: catId.toString() } };
      const res = createMockRes();

      await catalogController.explorePublicCatalog(req, res);

      assert.strictEqual(res.statusCode, 200);
      assert.strictEqual(res.body.displayMode, "products_only");
      assert.strictEqual(res.body.hasSubCategories, false);
      assert.strictEqual(res.body.hasDirectProducts, true);
      assert.strictEqual(res.body.directProducts.length, 1);
    });
  });
});
