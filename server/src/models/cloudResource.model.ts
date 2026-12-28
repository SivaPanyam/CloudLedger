import mongoose, { Schema, type Document, type Model, type Types } from 'mongoose';
import {
  CLOUD_PROVIDERS,
  RESOURCE_STATUSES,
  type CloudProvider,
  type ResourceStatus,
} from './constants.js';

export interface CloudResourceDocument extends Document {
  ownerId: Types.ObjectId;
  projectId: Types.ObjectId;
  name: string;
  resourceType: string;
  provider: CloudProvider;
  region: string;
  externalResourceId: string | null;
  status: ResourceStatus;
  estimatedMonthlyCostMinor: number;
  currency: 'INR';
  utilizationPercentage: number | null;
  utilizationMeasuredAt: Date | null;
  tags: string[];
  notes: string;
  terminatedAt: Date | null;
  createdAt: Date;
  updatedAt: Date;
}

const cloudResourceSchema = new Schema<CloudResourceDocument>(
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
    name: {
      type: String,
      required: true,
      trim: true,
      minlength: 1,
      maxlength: 120,
    },
    resourceType: {
      type: String,
      required: true,
      trim: true,
      lowercase: true,
      minlength: 1,
      maxlength: 64,
    },
    provider: {
      type: String,
      enum: CLOUD_PROVIDERS,
      required: true,
    },
    region: {
      type: String,
      required: true,
      trim: true,
      minlength: 1,
      maxlength: 64,
    },
    externalResourceId: {
      type: String,
      trim: true,
      maxlength: 128,
      default: null,
    },
    status: {
      type: String,
      enum: RESOURCE_STATUSES,
      default: 'running',
      required: true,
    },
    estimatedMonthlyCostMinor: {
      type: Number,
      required: true,
      min: 0,
      validate: {
        validator: (value: number) => Number.isSafeInteger(value) && value >= 0,
        message: 'estimatedMonthlyCostMinor must be a non-negative safe integer',
      },
    },
    currency: {
      type: String,
      enum: ['INR'],
      default: 'INR',
      required: true,
    },
    utilizationPercentage: {
      type: Number,
      min: 0,
      max: 100,
      default: null,
    },
    utilizationMeasuredAt: {
      type: Date,
      default: null,
    },
    tags: {
      type: [String],
      default: [],
      validate: {
        validator: (tags: string[]) => Array.isArray(tags) && tags.length <= 10,
        message: 'A resource can have at most 10 tags',
      },
    },
    notes: {
      type: String,
      trim: true,
      maxlength: 1000,
      default: '',
    },
    terminatedAt: {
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

cloudResourceSchema.pre('validate', async function () {
  if (typeof this.externalResourceId === 'string') {
    const trimmed = this.externalResourceId.trim();
    this.externalResourceId = trimmed.length > 0 ? trimmed : null;
  }
  if (Array.isArray(this.tags)) {
    this.tags = this.tags.map((tag) => tag.trim()).filter((tag) => tag.length > 0);
  }
});

cloudResourceSchema.index({ ownerId: 1, status: 1, projectId: 1 });
cloudResourceSchema.index({ ownerId: 1, provider: 1, status: 1 });
cloudResourceSchema.index({ ownerId: 1, projectId: 1, createdAt: -1 });
cloudResourceSchema.index(
  { ownerId: 1, externalResourceId: 1 },
  {
    unique: true,
    partialFilterExpression: { externalResourceId: { $type: 'string' } },
  },
);

export const CloudResourceModel: Model<CloudResourceDocument> =
  (mongoose.models.CloudResource as Model<CloudResourceDocument> | undefined) ??
  mongoose.model<CloudResourceDocument>('CloudResource', cloudResourceSchema);
