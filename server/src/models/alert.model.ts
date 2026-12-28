import mongoose, { Schema, type Document, type Model, type Types } from 'mongoose';
import {
  ALERT_RESOLVED_REASONS,
  ALERT_SEVERITIES,
  ALERT_STATUSES,
  ALERT_THRESHOLDS,
  CLOUD_PROVIDERS,
  MONTH_KEY_REGEX,
  type AlertResolvedReason,
  type AlertSeverity,
  type AlertStatus,
  type AlertThreshold,
  type CloudProvider,
} from './constants.js';

export interface AlertDocument extends Document {
  ownerId: Types.ObjectId;
  budgetId: Types.ObjectId;
  projectId: Types.ObjectId | null;
  provider: CloudProvider | null;
  month: string;
  threshold: AlertThreshold;
  severity: AlertSeverity;
  title: string;
  message: string;
  status: AlertStatus;
  read: boolean;
  currency: 'INR';
  monthlyLimitMinor: number;
  actualSpendAtTriggerMinor: number;
  actualSpendLatestMinor: number;
  triggeredAt: Date;
  acknowledgedAt: Date | null;
  resolvedAt: Date | null;
  resolvedReason: AlertResolvedReason | null;
  reopenedCount: number;
  createdAt: Date;
  updatedAt: Date;
}

const alertSchema = new Schema<AlertDocument>(
  {
    ownerId: {
      type: Schema.Types.ObjectId,
      ref: 'User',
      required: true,
    },
    budgetId: {
      type: Schema.Types.ObjectId,
      ref: 'Budget',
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
    threshold: {
      type: Number,
      enum: ALERT_THRESHOLDS,
      required: true,
    },
    severity: {
      type: String,
      enum: ALERT_SEVERITIES,
      required: true,
    },
    title: {
      type: String,
      required: true,
      trim: true,
      maxlength: 200,
    },
    message: {
      type: String,
      required: true,
      trim: true,
      maxlength: 1000,
    },
    status: {
      type: String,
      enum: ALERT_STATUSES,
      default: 'open',
      required: true,
    },
    read: {
      type: Boolean,
      default: false,
      required: true,
    },
    currency: {
      type: String,
      enum: ['INR'],
      default: 'INR',
      required: true,
    },
    monthlyLimitMinor: {
      type: Number,
      required: true,
      min: 1,
    },
    actualSpendAtTriggerMinor: {
      type: Number,
      required: true,
      min: 0,
    },
    actualSpendLatestMinor: {
      type: Number,
      required: true,
      min: 0,
    },
    triggeredAt: {
      type: Date,
      required: true,
      default: Date.now,
    },
    acknowledgedAt: {
      type: Date,
      default: null,
    },
    resolvedAt: {
      type: Date,
      default: null,
    },
    resolvedReason: {
      type: String,
      enum: [...ALERT_RESOLVED_REASONS, null],
      default: null,
    },
    reopenedCount: {
      type: Number,
      default: 0,
      required: true,
      min: 0,
    },
  },
  {
    timestamps: true,
    strict: true,
    versionKey: false,
  },
);

alertSchema.index({ budgetId: 1, month: 1, threshold: 1 }, { unique: true });
alertSchema.index({ ownerId: 1, status: 1, month: 1, triggeredAt: -1 });

export const AlertModel: Model<AlertDocument> =
  (mongoose.models.Alert as Model<AlertDocument> | undefined) ??
  mongoose.model<AlertDocument>('Alert', alertSchema);
