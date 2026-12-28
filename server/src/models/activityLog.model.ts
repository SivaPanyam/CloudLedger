import mongoose, { Schema, type Document, type Model, type Types } from 'mongoose';

export interface ActivityLogDocument extends Document {
  ownerId: Types.ObjectId;
  action: string;
  entityType: string;
  entityId: string | null;
  description: string;
  currency: 'INR';
  metadata: Record<string, unknown>;
  createdAt: Date;
  updatedAt: Date;
}

const activityLogSchema = new Schema<ActivityLogDocument>(
  {
    ownerId: {
      type: Schema.Types.ObjectId,
      ref: 'User',
      required: true,
    },
    action: {
      type: String,
      required: true,
      trim: true,
      maxlength: 80,
    },
    entityType: {
      type: String,
      required: true,
      trim: true,
      maxlength: 64,
    },
    entityId: {
      type: String,
      default: null,
      trim: true,
      maxlength: 128,
    },
    description: {
      type: String,
      required: true,
      trim: true,
      maxlength: 500,
    },
    currency: {
      type: String,
      enum: ['INR'],
      default: 'INR',
      required: true,
    },
    metadata: {
      type: Schema.Types.Mixed,
      default: {},
    },
  },
  {
    timestamps: true,
    strict: true,
    versionKey: false,
  },
);

activityLogSchema.index({ ownerId: 1, createdAt: -1 });
activityLogSchema.index({ ownerId: 1, entityType: 1, createdAt: -1 });

export const ActivityLogModel: Model<ActivityLogDocument> =
  (mongoose.models.ActivityLog as Model<ActivityLogDocument> | undefined) ??
  mongoose.model<ActivityLogDocument>('ActivityLog', activityLogSchema);
