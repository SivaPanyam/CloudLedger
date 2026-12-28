import type { Types } from 'mongoose';

export interface AuthenticatedUser {
  id: string;
  _id: Types.ObjectId;
  name: string;
  email: string;
  role: 'user';
  currency: 'INR';
  timezone: string;
  tokenVersion: number;
}

declare global {
  namespace Express {
    interface Request {
      user?: AuthenticatedUser;
      requestId?: string;
    }
  }
}

export {};
