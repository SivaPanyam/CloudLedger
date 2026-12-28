import fs from 'node:fs';
import mongoose from 'mongoose';
import { MongoMemoryServer } from 'mongodb-memory-server';
import { connectDb, disconnectDb } from '../src/config/db.js';
import {
  ActivityLogModel,
  AlertModel,
  BudgetModel,
  CloudResourceModel,
  ExpenseModel,
  ImportBatchModel,
  ProjectModel,
  UserModel,
} from '../src/models/index.js';

let mongoServer: MongoMemoryServer | null = null;
let fallbackUri: string | null = null;

function resolveSystemBinary(): string | undefined {
  const configured = process.env.MONGOMS_SYSTEM_BINARY?.trim();
  if (configured && fs.existsSync(configured)) {
    return configured;
  }
  const windowsDefault = 'C:\\Program Files\\MongoDB\\Server\\8.2\\bin\\mongod.exe';
  if (process.platform === 'win32' && fs.existsSync(windowsDefault)) {
    return windowsDefault;
  }
  return undefined;
}

export async function setupTestDb(): Promise<string> {
  process.env.NODE_ENV = 'test';

  const systemBinary = resolveSystemBinary();
  try {
    mongoServer = await MongoMemoryServer.create(
      systemBinary ? { binary: { systemBinary } } : undefined,
    );
    const uri = mongoServer.getUri();
    await connectDb(uri);
    await syncAllTestIndexes();
    return uri;
  } catch (err) {
    // Fallback to local mongod test database if binary download is unavailable
    const localUri =
      process.env.TEST_MONGODB_URI ??
      `mongodb://127.0.0.1:27017/cloudledger_test_${process.pid}`;
    try {
      await connectDb(localUri);
      fallbackUri = localUri;
      await syncAllTestIndexes();
      return localUri;
    } catch {
      const reason = err instanceof Error ? err.message : String(err);
      throw new Error(
        `Failed to start MongoMemoryServer (${reason}) and failed to connect to fallback ${localUri}. Set MONGOMS_SYSTEM_BINARY or start a local mongod instance.`,
      );
    }
  }
}

async function syncAllTestIndexes(): Promise<void> {
  const models = [
    UserModel,
    ProjectModel,
    CloudResourceModel,
    ExpenseModel,
    BudgetModel,
    AlertModel,
    ActivityLogModel,
    ImportBatchModel,
  ];
  await Promise.all(models.map((m) => m.syncIndexes()));
}

export async function clearTestDb(): Promise<void> {
  if (mongoose.connection.readyState !== 1) return;
  const collections = mongoose.connection.collections;
  await Promise.all(
    Object.values(collections).map((collection) => collection.deleteMany({})),
  );
}

export async function teardownTestDb(): Promise<void> {
  if (fallbackUri && mongoose.connection.readyState === 1 && mongoose.connection.db) {
    await mongoose.connection.db.dropDatabase();
    fallbackUri = null;
  }
  await disconnectDb();
  if (mongoServer) {
    await mongoServer.stop();
    mongoServer = null;
  }
}
