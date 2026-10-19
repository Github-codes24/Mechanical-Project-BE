const fs = require('fs');
const path = require('path');
const mongoose = require('mongoose');
const { EJSON } = require('bson');
require('dotenv').config({ path: path.join(__dirname, '..', '.env') });

const backupDatabase = async () => {
  const mongoUri = process.env.MONODB_URL;
  if (!mongoUri) {
    console.error('❌ Error: MONODB_URL environment variable is not defined in .env');
    process.exit(1);
  }

  const startTime = Date.now();
  console.log('🔄 Connecting to MongoDB database...');
  await mongoose.connect(mongoUri);

  const db = mongoose.connection.db;
  const dbName = db.databaseName;
  console.log(`✅ Connected successfully to database: [${dbName}]`);

  // Target backup directories
  const backupBaseDir = path.join(__dirname, '..', 'database_backup');
  const collectionsDir = path.join(backupBaseDir, 'collections');

  if (!fs.existsSync(collectionsDir)) {
    fs.mkdirSync(collectionsDir, { recursive: true });
  }

  // Fetch all collections
  const collections = await db.listCollections().toArray();
  collections.sort((a, b) => a.name.localeCompare(b.name));

  console.log(`📦 Found ${collections.length} collections to export.\n`);

  const summary = {
    database: dbName,
    exportedAt: new Date().toISOString(),
    format: 'MongoDB Extended JSON (EJSON Canonical v2) - compatible with MongoDB Compass, mongoimport, and Node.js',
    totalCollections: collections.length,
    totalDocuments: 0,
    collections: {},
  };

  const fullBackupData = {
    metadata: {},
    collections: {},
  };

  for (const colInfo of collections) {
    const colName = colInfo.name;
    const collection = db.collection(colName);

    // Fetch all documents from the collection
    const docs = await collection.find({}).toArray();
    const docCount = docs.length;
    summary.totalDocuments += docCount;

    // Convert to canonical Extended JSON (preserves ObjectId, Date, NumberLong, etc.)
    const jsonString = EJSON.stringify(docs, null, 2);

    // Save individual collection JSON file
    const filePath = path.join(collectionsDir, `${colName}.json`);
    fs.writeFileSync(filePath, jsonString, 'utf-8');

    const fileSizeBytes = Buffer.byteLength(jsonString, 'utf-8');
    const fileSizeFormatted = fileSizeBytes > 1024 * 1024
      ? `${(fileSizeBytes / (1024 * 1024)).toFixed(2)} MB`
      : `${(fileSizeBytes / 1024).toFixed(2)} KB`;

    summary.collections[colName] = {
      documents: docCount,
      file: `collections/${colName}.json`,
      fileSizeBytes,
      fileSizeFormatted,
    };

    fullBackupData.collections[colName] = docs;

    console.log(`  📄 Exported [${colName.padEnd(25)}] -> ${String(docCount).padStart(5)} docs (${fileSizeFormatted})`);
  }

  // Write metadata.json
  summary.durationMs = Date.now() - startTime;
  summary.durationSeconds = ((Date.now() - startTime) / 1000).toFixed(2);
  fullBackupData.metadata = summary;

  const metadataPath = path.join(backupBaseDir, 'metadata.json');
  fs.writeFileSync(metadataPath, JSON.stringify(summary, null, 2), 'utf-8');

  // Write single full_backup.json
  console.log('\n📦 Creating consolidated single-file backup [full_backup.json]...');
  const fullBackupJsonString = EJSON.stringify(fullBackupData, null, 2);
  const fullBackupPath = path.join(backupBaseDir, 'full_backup.json');
  fs.writeFileSync(fullBackupPath, fullBackupJsonString, 'utf-8');

  const fullSizeFormatted = (Buffer.byteLength(fullBackupJsonString, 'utf-8') / (1024 * 1024)).toFixed(2);
  console.log(`✅ Single-file backup created: full_backup.json (${fullSizeFormatted} MB)`);

  console.log(`\n========================================================`);
  console.log(`🎉 BACKUP COMPLETED SUCCESSFULLY!`);
  console.log(`   - Database:        ${dbName}`);
  console.log(`   - Collections:     ${summary.totalCollections}`);
  console.log(`   - Total Documents: ${summary.totalDocuments}`);
  console.log(`   - Destination:     ${backupBaseDir}`);
  console.log(`   - Duration:        ${summary.durationSeconds}s`);
  console.log(`========================================================\n`);

  await mongoose.disconnect();
};

if (require.main === module) {
  backupDatabase().catch((err) => {
    console.error('❌ Backup failed with error:', err);
    process.exit(1);
  });
}

module.exports = backupDatabase;
