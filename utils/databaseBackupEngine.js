const mongoose = require("mongoose");
const { EJSON } = require("bson");
const zlib = require("zlib");
const archiver = require("archiver");
const { PassThrough } = require("stream");

/**
 * Format bytes into readable string (KB, MB)
 */
const formatBytes = (bytes) => {
  if (!bytes || bytes === 0) return "0 KB";
  if (bytes > 1024 * 1024) {
    return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
  }
  return `${(bytes / 1024).toFixed(2)} KB`;
};

/**
 * Generates formatted timestamp string e.g. "2026-10-26_113000"
 */
const getBackupTimestamp = () => {
  const d = new Date();
  const pad = (n) => String(n).padStart(2, "0");
  const yyyy = d.getFullYear();
  const mm = pad(d.getMonth() + 1);
  const dd = pad(d.getDate());
  const hh = pad(d.getHours());
  const min = pad(d.getMinutes());
  const ss = pad(d.getSeconds());
  return `${yyyy}-${mm}-${dd}_${hh}${min}${ss}`;
};

/**
 * Generates full database backup in Canonical Extended JSON (EJSON)
 * Returns object containing memory Buffer, JSON string, and complete metadata.
 */
const generateDatabaseBackupJson = async () => {
  const startTime = Date.now();

  const db = mongoose.connection.db;
  if (!db) {
    throw new Error("MongoDB database connection is not active.");
  }

  const dbName = db.databaseName || "mechanical_db";

  // List all collections in MongoDB
  const rawCollections = await db.listCollections().toArray();
  // Filter out internal system collections if any
  const collections = rawCollections
    .filter((c) => !c.name.startsWith("system."))
    .sort((a, b) => a.name.localeCompare(b.name));

  const metadata = {
    database: dbName,
    exportedAt: new Date().toISOString(),
    format: "MongoDB Extended JSON (EJSON Canonical v2)",
    totalCollections: collections.length,
    totalDocuments: 0,
    collectionsSummary: {},
  };

  const backupData = {
    metadata: {},
    collections: {},
  };

  for (const colInfo of collections) {
    const colName = colInfo.name;
    const collection = db.collection(colName);

    const docs = await collection.find({}).toArray();
    const docCount = docs.length;

    metadata.totalDocuments += docCount;
    metadata.collectionsSummary[colName] = {
      documents: docCount,
    };

    backupData.collections[colName] = docs;
  }

  const durationMs = Date.now() - startTime;
  metadata.durationMs = durationMs;
  metadata.durationSeconds = (durationMs / 1000).toFixed(2);
  backupData.metadata = metadata;

  // Convert to formatted canonical EJSON string
  const jsonString = EJSON.stringify(backupData, null, 2);
  const buffer = Buffer.from(jsonString, "utf-8");
  const fileSizeBytes = buffer.length;
  const fileSizeFormatted = formatBytes(fileSizeBytes);

  const timestamp = getBackupTimestamp();
  const fileName = `${dbName}_backup_${timestamp}.json`;

  return {
    buffer,
    jsonString,
    fileName,
    fileSizeBytes,
    fileSizeFormatted,
    metadata,
  };
};

/**
 * Generates compressed Gzip archive of the backup for bandwidth & email attachment optimization
 * Format: .json.gz (Single compressed archive, 100% restorable via EJSON)
 */
const generateDatabaseBackupGzip = async () => {
  const backup = await generateDatabaseBackupJson();
  const compressedBuffer = zlib.gzipSync(backup.buffer);
  const compressedSizeBytes = compressedBuffer.length;
  const compressedSizeFormatted = formatBytes(compressedSizeBytes);
  const fileNameGz = `${backup.fileName}.gz`;

  return {
    buffer: compressedBuffer,
    fileName: fileNameGz,
    rawFileName: backup.fileName,
    originalSizeBytes: backup.fileSizeBytes,
    fileSizeBytes: compressedSizeBytes,
    fileSizeFormatted: compressedSizeFormatted,
    metadata: backup.metadata,
  };
};

/**
 * Generates Collection-Wise ZIP Archive of the database backup
 * Format: .zip (Contains individual <collection_name>.json + _metadata.json)
 * Best for single collection inspection & modular restores
 */
const generateDatabaseBackupZip = async () => {
  const startTime = Date.now();

  const db = mongoose.connection.db;
  if (!db) {
    throw new Error("MongoDB database connection is not active.");
  }

  const dbName = db.databaseName || "mechanical_db";
  const rawCollections = await db.listCollections().toArray();
  const collections = rawCollections
    .filter((c) => !c.name.startsWith("system."))
    .sort((a, b) => a.name.localeCompare(b.name));

  const metadata = {
    database: dbName,
    exportedAt: new Date().toISOString(),
    format: "MongoDB Extended JSON (EJSON Collections ZIP)",
    totalCollections: collections.length,
    totalDocuments: 0,
    collectionsSummary: {},
  };

  const archive = archiver("zip", { zlib: { level: 9 } });
  const chunks = [];
  const passThrough = new PassThrough();
  archive.pipe(passThrough);

  passThrough.on("data", (chunk) => chunks.push(chunk));

  const archivePromise = new Promise((resolve, reject) => {
    passThrough.on("end", () => resolve(Buffer.concat(chunks)));
    archive.on("error", (err) => reject(err));
  });

  for (const colInfo of collections) {
    const colName = colInfo.name;
    const collection = db.collection(colName);
    const docs = await collection.find({}).toArray();
    const docCount = docs.length;

    metadata.totalDocuments += docCount;
    metadata.collectionsSummary[colName] = { documents: docCount };

    const colJson = EJSON.stringify(docs, null, 2);
    archive.append(colJson, { name: `${colName}.json` });
  }

  const durationMs = Date.now() - startTime;
  metadata.durationMs = durationMs;
  metadata.durationSeconds = (durationMs / 1000).toFixed(2);

  archive.append(JSON.stringify(metadata, null, 2), { name: "_metadata.json" });
  await archive.finalize();

  const zipBuffer = await archivePromise;
  const fileSizeBytes = zipBuffer.length;
  const timestamp = getBackupTimestamp();
  const fileName = `${dbName}_collections_${timestamp}.zip`;

  return {
    buffer: zipBuffer,
    fileName,
    fileSizeBytes,
    fileSizeFormatted: formatBytes(fileSizeBytes),
    metadata,
  };
};

module.exports = {
  generateDatabaseBackupJson,
  generateDatabaseBackupGzip,
  generateDatabaseBackupZip,
  formatBytes,
  getBackupTimestamp,
};

