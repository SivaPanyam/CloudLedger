import mongoose, { Schema, type Model, type Types } from 'mongoose';
import { IMPORT_BATCH_STATUSES, type ImportBatchStatus } from './constants.js';

export interface ImportBatch {
  _id: Types.ObjectId;
  ownerId: Types.ObjectId;
  filename: string;
  status: ImportBatchStatus;
  fileSha256: string;
  currency: 'INR';
  totalRows: number;
  validRows: number;
  duplicateRows: number;
  errorRows: number;
  stagedRows: Record<string, unknown>[];
  errors: Record<string, unknown>[];
  insertedCount: number;
  commitStartedAt: Date | null;
  committedAt: Date | null;
  failureReason: string | null;
  expiresAt: Date;
  createdAt: Date;
  updatedAt: Date;
}

export type ImportBatchDocument = mongoose.HydratedDocument<ImportBatch>;

const mixedObjectSubSchema = new Schema<Record<string, unknown>>(
  {},
  { strict: false, _id: false, versionKey: false },
);

const importBatchSchema = new Schema<ImportBatch>(
  {
    ownerId: {
      type: Schema.Types.ObjectId,
      ref: 'User',
      required: true,
    },
    filename: {
      type: String,
      required: true,
      trim: true,
      maxlength: 255,
    },
    status: {
      type: String,
      enum: IMPORT_BATCH_STATUSES,
      default: 'pending',
      required: true,
    },
    fileSha256: {
      type: String,
      required: true,
      trim: true,
    },
    currency: {
      type: String,
      enum: ['INR'],
      default: 'INR',
      required: true,
    },
    totalRows: {
      type: Number,
      required: true,
      min: 0,
    },
    validRows: {
      type: Number,
      required: true,
      min: 0,
    },
    duplicateRows: {
      type: Number,
      required: true,
      min: 0,
    },
    errorRows: {
      type: Number,
      required: true,
      min: 0,
    },
    stagedRows: {
      type: [mixedObjectSubSchema],
      default: [],
    },
    errors: {
      type: [mixedObjectSubSchema],
      default: [],
    },
    insertedCount: {
      type: Number,
      default: 0,
      min: 0,
    },
    commitStartedAt: {
      type: Date,
      default: null,
    },
    committedAt: {
      type: Date,
      default: null,
    },
    failureReason: {
      type: String,
      default: null,
      maxlength: 1000,
    },
    expiresAt: {
      type: Date,
      required: true,
    },
  },
  {
    timestamps: true,
    strict: true,
    versionKey: false,
    suppressReservedKeysWarning: true,
  },
);

importBatchSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });
importBatchSchema.index({ ownerId: 1, createdAt: -1 });

export const ImportBatchModel: Model<ImportBatch> =
  (mongoose.models.ImportBatch as Model<ImportBatch> | undefined) ??
  mongoose.model<ImportBatch>('ImportBatch', importBatchSchema);
