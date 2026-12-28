import mongoose, { Schema, type Document, type Model, type Types } from 'mongoose';
import {
  CLOUD_PROVIDERS,
  EXPENSE_SOURCES,
  MONTH_KEY_REGEX,
  type CloudProvider,
  type ExpenseSource,
} from './constants.js';

export interface ExpenseDocument extends Document {
  ownerId: Types.ObjectId;
  projectId: Types.ObjectId;
  resourceId: Types.ObjectId | null;
  provider: CloudProvider;
  category: string;
  description: string;
  amountMinor: number;
  currency: 'INR';
  incurredAt: Date;
  billingMonth: string;
  source: ExpenseSource;
  importBatchId: Types.ObjectId | null;
  dedupHash: string | null;
  createdAt: Date;
  updatedAt: Date;
}

const expenseSchema = new Schema<ExpenseDocument>(
  {
    ownerId: {
      type: Schema.Types.ObjectId,
      ref: 'User',
      required: true,
    },
    projectId: {
      type: Schema.Types.ObjectId,
      ref: 'Project',
      required: true,
    },
    resourceId: {
      type: Schema.Types.ObjectId,
      ref: 'CloudResource',
      default: null,
    },
    provider: {
      type: String,
      enum: CLOUD_PROVIDERS,
      required: true,
    },
    category: {
      type: String,
      required: true,
      trim: true,
      lowercase: true,
      minlength: 1,
      maxlength: 64,
    },
    description: {
      type: String,
      required: true,
      trim: true,
      minlength: 1,
      maxlength: 500,
    },
    amountMinor: {
      type: Number,
      required: true,
      min: 1,
      validate: {
        validator: (value: number) => Number.isSafeInteger(value) && value >= 1,
        message: 'amountMinor must be a positive safe integer',
      },
    },
    currency: {
      type: String,
      enum: ['INR'],
      default: 'INR',
      required: true,
    },
    incurredAt: {
      type: Date,
      required: true,
    },
    billingMonth: {
      type: String,
      required: true,
      match: MONTH_KEY_REGEX,
    },
    source: {
      type: String,
      enum: EXPENSE_SOURCES,
      default: 'manual',
      required: true,
    },
    importBatchId: {
      type: Schema.Types.ObjectId,
      ref: 'ImportBatch',
      default: null,
    },
    dedupHash: {
      type: String,
      default: null,
    },
  },
  {
    timestamps: true,
    strict: true,
    versionKey: false,
  },
);

expenseSchema.index({ ownerId: 1, billingMonth: 1, incurredAt: -1 });
expenseSchema.index({ ownerId: 1, projectId: 1, billingMonth: 1 });
expenseSchema.index({ ownerId: 1, billingMonth: 1, provider: 1 });
expenseSchema.index({ ownerId: 1, billingMonth: 1, category: 1 });
expenseSchema.index({ ownerId: 1, dedupHash: 1 });
expenseSchema.index(
  { ownerId: 1, resourceId: 1 },
  { partialFilterExpression: { resourceId: { $type: 'objectId' } } },
);
expenseSchema.index(
  { ownerId: 1, importBatchId: 1 },
  { partialFilterExpression: { importBatchId: { $type: 'objectId' } } },
);

export const ExpenseModel: Model<ExpenseDocument> =
  (mongoose.models.Expense as Model<ExpenseDocument> | undefined) ??
  mongoose.model<ExpenseDocument>('Expense', expenseSchema);
