import { connectDb, disconnectDb } from '../server/src/config/db.js';
import { logger } from '../server/src/config/logger.js';
import {
  ActivityLogModel,
  AlertModel,
  BudgetModel,
  CloudResourceModel,
  ExpenseModel,
  ImportBatchModel,
  ProjectModel,
  UserModel,
} from '../server/src/models/index.js';

async function main(): Promise<void> {
  await connectDb();
  try {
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

    for (const model of models) {
      await model.syncIndexes();
      logger.info({ model: model.modelName }, 'Synchronized indexes');
    }
  } finally {
    await disconnectDb();
  }
}

main().catch((err) => {
  logger.error({ err }, 'Failed to create indexes');
  process.exit(1);
});
