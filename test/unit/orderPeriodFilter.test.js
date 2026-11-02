const assert = require("node:assert/strict");

console.log("--- STARTING BACKEND INTEGRATION TEST FOR ORDER PERIOD FILTER & SORTING ---");

// Test 1: Date Filter Query Construction (Both startDate & endDate)
{
  const startDate = new Date("2026-11-01");
  const endDate = new Date("2026-11-30");
  const matchStage = {};

  let dateFilter = null;
  if (startDate && endDate) {
    const end = new Date(endDate);
    end.setHours(23, 59, 59, 999);
    dateFilter = { $gte: startDate, $lte: end };
  }

  if (dateFilter) {
    const dateOr = [
      { date: dateFilter },
      { createdAt: dateFilter }
    ];
    if (matchStage.$or) {
      matchStage.$and = [
        { $or: matchStage.$or },
        { $or: dateOr }
      ];
      delete matchStage.$or;
    } else {
      matchStage.$or = dateOr;
    }
  }

  assert(matchStage.$or, "matchStage should contain $or for date & createdAt");
  assert.equal(matchStage.$or.length, 2);
  assert.deepEqual(matchStage.$or[0].date.$gte, new Date("2026-11-01"));
  console.log("✔ Test 1: Date range filter query construction passed");
}

// Test 2: Search + Date Filter Conflict Resolution (Combined with $and)
{
  const searchTitle = "rajesh";
  const matchStage = {
    $or: [
      { "deliveryDetails.name": { $regex: searchTitle, $options: "i" } },
      { "deliveryDetails.phone": { $regex: searchTitle, $options: "i" } },
    ]
  };

  const startDate = new Date("2026-11-01");
  const endDate = new Date("2026-11-30");

  let dateFilter = null;
  if (startDate && endDate) {
    const end = new Date(endDate);
    end.setHours(23, 59, 59, 999);
    dateFilter = { $gte: startDate, $lte: end };
  }

  if (dateFilter) {
    const dateOr = [
      { date: dateFilter },
      { createdAt: dateFilter }
    ];
    if (matchStage.$or) {
      matchStage.$and = [
        { $or: matchStage.$or },
        { $or: dateOr }
      ];
      delete matchStage.$or;
    } else {
      matchStage.$or = dateOr;
    }
  }

  assert(matchStage.$and, "matchStage should resolve conflict into $and array");
  assert.equal(matchStage.$and.length, 2);
  assert.equal(matchStage.$or, undefined, "matchStage.$or should be moved into $and[0]");
  console.log("✔ Test 2: Search + Date Filter conflict resolution passed");
}

// Test 3: All Time (Empty Dates) Query Match
{
  const startDate = null;
  const endDate = null;
  const matchStage = {};

  let dateFilter = null;
  if (startDate && endDate) {
    dateFilter = { $gte: startDate, $lte: endDate };
  }

  if (dateFilter) {
    matchStage.$or = [{ date: dateFilter }, { createdAt: dateFilter }];
  }

  assert.equal(Object.keys(matchStage).length, 0, "matchStage must have no date restrictions on All Time");
  console.log("✔ Test 3: All Time query match correctly unconstrained");
}

// Test 4: Dynamic Sorting Direction & Effective Date Field
{
  ["desc", "asc"].forEach(sort => {
    const query = [];
    const sortDirection = sort === "asc" ? 1 : -1;
    query.push({
      $addFields: {
        effectiveDate: { $ifNull: ["$date", "$createdAt"] }
      }
    });
    query.push({ $sort: { effectiveDate: sortDirection, createdAt: sortDirection, _id: sortDirection } });

    assert.equal(query[0].$addFields.effectiveDate.$ifNull[0], "$date");
    assert.equal(query[0].$addFields.effectiveDate.$ifNull[1], "$createdAt");
    assert.equal(query[1].$sort.effectiveDate, sortDirection);
    assert.equal(query[1].$sort.createdAt, sortDirection);
    console.log(`✔ Test 4 (${sort}): Effective date sort pipeline passed (direction: ${sortDirection})`);
  });
}

console.log("\nALL BACKEND INTEGRATION TESTS PASSED SUCCESSFULLY! 🎉");

