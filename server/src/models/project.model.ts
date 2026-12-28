import mongoose, { Schema, type Document, type Model, type Types } from 'mongoose';
import { PROJECT_STATUSES, type ProjectStatus } from './constants.js';

export interface ProjectDocument extends Document {
  ownerId: Types.ObjectId;
  name: string;
  normalizedName: string;
  description: string;
  status: ProjectStatus;
  currency: 'INR';
  archivedAt: Date | null;
  createdAt: Date;
  updatedAt: Date;
}

const projectSchema = new Schema<ProjectDocument>(
  {
    ownerId: {
      type: Schema.Types.ObjectId,
      ref: 'User',
      required: true,
    },
    name: {
      type: String,
      required: true,
      trim: true,
      minlength: 1,
      maxlength: 100,
    },
    normalizedName: {
      type: String,
      required: true,
      lowercase: true,
      trim: true,
    },
    description: {
      type: String,
      trim: true,
      maxlength: 500,
      default: '',
    },
    status: {
      type: String,
      enum: PROJECT_STATUSES,
      default: 'active',
      required: true,
    },
    currency: {
      type: String,
      enum: ['INR'],
      default: 'INR',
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

projectSchema.pre('validate', async function () {
  if (typeof this.name === 'string') {
    this.normalizedName = this.name.trim().toLowerCase();
  }
});

projectSchema.index({ ownerId: 1, normalizedName: 1 }, { unique: true });
projectSchema.index({ ownerId: 1, status: 1, createdAt: -1 });

export const ProjectModel: Model<ProjectDocument> =
  (mongoose.models.Project as Model<ProjectDocument> | undefined) ??
  mongoose.model<ProjectDocument>('Project', projectSchema);
