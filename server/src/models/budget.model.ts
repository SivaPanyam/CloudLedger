import mongoose, { Schema, type Document, type Model, type Types } from 'mongoose';
import { CLOUD_PROVIDERS, MONTH_KEY_REGEX, type CloudProvider } from './constants.js';

export interface BudgetDocument extends Document {
  ownerId: Types.ObjectId;
  projectId: Types.ObjectId | null;
  provider: CloudProvider | null;
  month: string;
  name: string;
  monthlyLimitMinor: number;
  currency: 'INR';
  thresholdPercentages: number[];
  active: boolean;
  archivedAt: Date | null;
  createdAt: Date;
  updatedAt: Date;
}

const budgetSchema = new Schema<BudgetDocument>(
  {
    ownerId: {
      type: Schema.Types.ObjectId,
      ref: 'User',
      required: true,
    },
    projectId: {
      type: Schema.Types.ObjectId,
      ref: 'Project',
      default: null,
    },
    provider: {
      type: String,
      enum: [...CLOUD_PROVIDERS, null],
      default: null,
    },
    month: {
      type: String,
      required: true,
      match: MONTH_KEY_REGEX,
    },
    name: {
      type: String,
      required: true,
      trim: true,
      minlength: 1,
      maxlength: 120,
    },
    monthlyLimitMinor: {
      type: Number,
      required: true,
      min: 1,
      validate: {
        validator: (value: number) => Number.isSafeInteger(value) && value >= 1,
        message: 'monthlyLimitMinor must be a positive safe integer',
      },
    },
    currency: {
      type: String,
      enum: ['INR'],
      default: 'INR',
      required: true,
    },
    thresholdPercentages: {
      type: [Number],
      default: [80, 90, 100],
      required: true,
    },
    active: {
      type: Boolean,
      default: true,
      required: true,
    },
    archivedAt: {
      type: Date,
      default: null,
    },
  },
  {
    timestamps: true,
    strict: true,
    versionKey: false,
  },
);

budgetSchema.index(
  { ownerId: 1, projectId: 1, provider: 1, month: 1 },
  {
    unique: true,
    partialFilterExpression: { active: true },
  },
);
budgetSchema.index({ ownerId: 1, month: 1, active: 1 });

export const BudgetModel: Model<BudgetDocument> =
  (mongoose.models.Budget as Model<BudgetDocument> | undefined) ??
  mongoose.model<BudgetDocument>('Budget', budgetSchema);
