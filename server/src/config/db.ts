import mongoose from 'mongoose';
import { env } from './env.js';
import { logger } from './logger.js';

let transactionsSupported = false;

async function probeTransactionsSupport(): Promise<boolean> {
  const db = mongoose.connection.db;
  if (!db) return false;

  const admin = db.admin();
  try {
    const info = await admin.command({ hello: 1 });
    return Boolean(info.setName) || info.msg === 'isdbgrid';
  } catch {
    try {
      const legacyInfo = await admin.command({ ismaster: 1 });
      return Boolean(legacyInfo.setName) || legacyInfo.msg === 'isdbgrid';
    } catch {
      return false;
    }
  }
}

export async function connectDb(uri: string = env.MONGODB_URI): Promise<typeof mongoose> {
  mongoose.set('strictQuery', true);
  const conn = await mongoose.connect(uri);
  transactionsSupported = await probeTransactionsSupport();
  logger.info({ transactionsSupported }, 'Connected to MongoDB');
  return conn;
}

export async function disconnectDb(): Promise<void> {
  transactionsSupported = false;
  if (mongoose.connection.readyState !== 0) {
    await mongoose.disconnect();
    logger.info('Disconnected from MongoDB');
  }
}

export function isDbReady(): boolean {
  return mongoose.connection.readyState === 1;
}

export function supportsTransactions(): boolean {
  return isDbReady() && transactionsSupported;
}
