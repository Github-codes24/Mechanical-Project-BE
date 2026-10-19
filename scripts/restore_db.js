const fs = require('fs');
const path = require('path');
const mongoose = require('mongoose');
const { EJSON } = require('bson');
require('dotenv').config({ path: path.join(__dirname, '..', '.env') });

const parseArgs = () => {
  const args = process.argv.slice(2);
  const options = {
    drop: false,
    dryRun: false,
    targetUri: null,
    specificCollection: null,
  };

  for (const arg of args) {
    if (arg === '--drop') options.drop = true;
    else if (arg === '--dry-run') options.dryRun = true;
    else if (arg.startsWith('--uri=')) options.targetUri = arg.split('=')[1];
    else if (arg.startsWith('--collection=')) options.specificCollection = arg.split('=')[1];
  }

  return options;
};

const restoreDatabase = async () => {
  const options = parseArgs();
  const targetUri = options.targetUri || process.env.RESTORE_MONGO_URI || process.env.MONODB_URL;

  if (!targetUri) {
    console.error('❌ Error: Target MongoDB URI is not provided. Pass --uri="<uri>" or set MONODB_URL in .env');
    process.exit(1);
  }

  const backupBaseDir = path.join(__dirname, '..', 'database_backup');
  const collectionsDir = path.join(backupBaseDir, 'collections');

  if (!fs.existsSync(backupBaseDir)) {
    console.error(`❌ Error: Backup directory not found at: ${backupBaseDir}`);
    process.exit(1);
  }

  console.log(`\n========================================================`);
  console.log(`🔄 RESTORING MONGODB DATABASE`);
  console.log(`   - Target URI:    ${targetUri.replace(/\/\/([^:]+):([^@]+)@/, '//***:***@')}`);
  console.log(`   - Drop Existing: ${options.drop ? 'YES (--drop enabled)' : 'NO (merge/upsert)'}`);
  console.log(`   - Dry Run:       ${options.dryRun ? 'YES (no changes will be made)' : 'NO'}`);
  if (options.specificCollection) {
    console.log(`   - Filter:        Only collection [${options.specificCollection}]`);
  }
  console.log(`========================================================\n`);

  if (!options.dryRun) {
    await mongoose.connect(targetUri);
    console.log(`✅ Connected to target database: [${mongoose.connection.db.databaseName}]\n`);
  }

  const db = mongoose.connection.db;
  let totalRestoredDocs = 0;
  let totalRestoredCollections = 0;

  // Check if collections/ directory exists
  if (fs.existsSync(collectionsDir)) {
    const jsonFiles = fs.readdirSync(collectionsDir).filter((f) => f.endsWith('.json'));

    for (const file of jsonFiles) {
      const colName = path.basename(file, '.json');

      if (options.specificCollection && colName !== options.specificCollection) {
        continue;
      }

      const filePath = path.join(collectionsDir, file);
      const rawContent = fs.readFileSync(filePath, 'utf-8');
      const docs = EJSON.parse(rawContent);

      if (!Array.isArray(docs)) {
        console.warn(`  ⚠️ Skipping [${colName}]: file content is not a JSON array.`);
        continue;
      }

      if (options.dryRun) {
        console.log(`  🔍 [Dry-Run] Would restore [${colName.padEnd(25)}] -> ${docs.length} docs`);
        totalRestoredDocs += docs.length;
        totalRestoredCollections++;
        continue;
      }

      const collection = db.collection(colName);

      if (options.drop) {
        try {
          await collection.drop();
        } catch (err) {
          // Ignore NamespaceNotFound error if collection did not exist yet
          if (err.code !== 26) {
            console.warn(`  ⚠️ Warning dropping ${colName}: ${err.message}`);
          }
        }
      }

      if (docs.length > 0) {
        if (options.drop) {
          // Clean insert
          await collection.insertMany(docs, { ordered: false });
        } else {
          // Upsert using bulkWrite to avoid duplicate key errors on _id
          const operations = docs.map((doc) => ({
            replaceOne: {
              filter: { _id: doc._id },
              replacement: doc,
              upsert: true,
            },
          }));
          await collection.bulkWrite(operations, { ordered: false });
        }
      }

      console.log(`  ✅ Restored [${colName.padEnd(25)}] -> ${String(docs.length).padStart(5)} docs`);
      totalRestoredDocs += docs.length;
      totalRestoredCollections++;
    }
  } else {
    // Fallback to full_backup.json
    const fullBackupPath = path.join(backupBaseDir, 'full_backup.json');
    if (!fs.existsSync(fullBackupPath)) {
      console.error('❌ Error: Neither collections directory nor full_backup.json found.');
      process.exit(1);
    }

    const fullContent = fs.readFileSync(fullBackupPath, 'utf-8');
    const fullData = EJSON.parse(fullContent);
    const collectionsObj = fullData.collections || {};

    for (const [colName, docs] of Object.entries(collectionsObj)) {
      if (options.specificCollection && colName !== options.specificCollection) {
        continue;
      }

      if (!Array.isArray(docs)) continue;

      if (!options.dryRun) {
        const collection = db.collection(colName);
        if (options.drop) {
          try { await collection.drop(); } catch (err) { /* ignore */ }
        }
        if (docs.length > 0) {
          if (options.drop) {
            await collection.insertMany(docs, { ordered: false });
          } else {
            const operations = docs.map((doc) => ({
              replaceOne: { filter: { _id: doc._id }, replacement: doc, upsert: true },
            }));
            await collection.bulkWrite(operations, { ordered: false });
          }
        }
      }

      console.log(`  ✅ Restored [${colName.padEnd(25)}] -> ${String(docs.length).padStart(5)} docs`);
      totalRestoredDocs += docs.length;
      totalRestoredCollections++;
    }
  }

  console.log(`\n========================================================`);
  console.log(`🎉 RESTORE COMPLETED SUCCESSFULLY!`);
  console.log(`   - Collections Restored: ${totalRestoredCollections}`);
  console.log(`   - Documents Restored:   ${totalRestoredDocs}`);
  console.log(`========================================================\n`);

  if (!options.dryRun) {
    await mongoose.disconnect();
  }
};

if (require.main === module) {
  restoreDatabase().catch((err) => {
    console.error('❌ Restore failed with error:', err);
    process.exit(1);
  });
}

module.exports = restoreDatabase;
