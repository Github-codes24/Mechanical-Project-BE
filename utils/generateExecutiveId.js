const SalesExecutive = require("../models/salesExecutiveModel");

const generateExecutiveId = async () => {
  try {
    // Find the latest executive by executiveId descending to prevent collision
    const lastExecutive = await SalesExecutive.findOne({ executiveId: /^SE-\d+$/ })
      .sort({ createdAt: -1 })
      .lean();

    if (lastExecutive && lastExecutive.executiveId) {
      const numStr = lastExecutive.executiveId.replace("SE-", "");
      const num = parseInt(numStr, 10);
      if (!isNaN(num)) {
        let candidateId = `SE-${(num + 1).toString().padStart(4, "0")}`;
        // Ensure no collision
        let existing = await SalesExecutive.findOne({ executiveId: candidateId });
        let nextNum = num + 1;
        while (existing) {
          nextNum++;
          candidateId = `SE-${nextNum.toString().padStart(4, "0")}`;
          existing = await SalesExecutive.findOne({ executiveId: candidateId });
        }
        return candidateId;
      }
    }

    const count = await SalesExecutive.countDocuments();
    let initialId = `SE-${(count + 1001).toString()}`;
    let existing = await SalesExecutive.findOne({ executiveId: initialId });
    let counter = count + 1001;
    while (existing) {
      counter++;
      initialId = `SE-${counter.toString()}`;
      existing = await SalesExecutive.findOne({ executiveId: initialId });
    }
    return initialId;
  } catch (error) {
    console.error("Error generating executive ID:", error);
    return `SE-${Date.now().toString().slice(-6)}`;
  }
};

module.exports = generateExecutiveId;
