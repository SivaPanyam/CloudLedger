import bcrypt from 'bcryptjs';
import { signAuthToken } from '../middleware/auth.js';
import { UserModel, type UserDocument } from '../models/user.model.js';
import type {
  ChangePasswordInput,
  LoginInput,
  RegisterInput,
  UpdateProfileInput,
} from '../schemas/auth.schema.js';
import { conflict, notFound, unauthorized } from '../utils/errors.js';
import { logActivity } from './activity.service.js';

const BCRYPT_ROUNDS = 12;
// Precomputed dummy bcrypt hash so missing-user logins take comparable CPU time
const DUMMY_BCRYPT_HASH =
  '$2b$12$CwTycUXWue0Thq9StjUM0uJ8u1uD1hN5kH4kL0qP6t3uX5w2xYz1W';

export interface PublicUserDto {
  id: string;
  name: string;
  email: string;
  role: 'user';
  currency: 'INR';
  timezone: string;
  lastLoginAt: Date | null;
  createdAt: Date;
  updatedAt: Date;
}

export function toPublicUser(user: Pick<
  UserDocument,
  '_id' | 'name' | 'email' | 'role' | 'currency' | 'timezone' | 'lastLoginAt' | 'createdAt' | 'updatedAt'
>): PublicUserDto {
  return {
    id: String(user._id),
    name: user.name,
    email: user.email,
    role: user.role,
    currency: user.currency,
    timezone: user.timezone,
    lastLoginAt: user.lastLoginAt,
    createdAt: user.createdAt,
    updatedAt: user.updatedAt,
  };
}

function isDuplicateKeyError(err: unknown): boolean {
  return (
    typeof err === 'object' &&
    err !== null &&
    (err as { code?: number }).code === 11000
  );
}

export async function registerUser(
  input: RegisterInput,
): Promise<{ user: PublicUserDto; token: string }> {
  const existing = await UserModel.exists({ email: input.email });
  if (existing) {
    throw conflict('An account with this email already exists', 'EMAIL_ALREADY_EXISTS');
  }

  const passwordHash = await bcrypt.hash(input.password, BCRYPT_ROUNDS);

  let user: UserDocument;
  try {
    user = await UserModel.create({
      name: input.name,
      email: input.email,
      passwordHash,
      role: 'user',
      currency: 'INR',
      timezone: 'Asia/Kolkata',
      tokenVersion: 0,
      lastLoginAt: new Date(),
    });
  } catch (err) {
    if (isDuplicateKeyError(err)) {
      throw conflict('An account with this email already exists', 'EMAIL_ALREADY_EXISTS');
    }
    throw err;
  }

  await logActivity({
    ownerId: user._id,
    action: 'auth.register',
    entityType: 'user',
    entityId: user._id,
    description: `Registered account ${user.email}`,
  });

  const token = signAuthToken(String(user._id), user.tokenVersion);
  return { user: toPublicUser(user), token };
}

export async function loginUser(
  input: LoginInput,
): Promise<{ user: PublicUserDto; token: string }> {
  const user = await UserModel.findOne({ email: input.email }).select('+passwordHash');

  if (!user) {
    await bcrypt.compare(input.password, DUMMY_BCRYPT_HASH);
    throw unauthorized('Invalid email or password', 'INVALID_CREDENTIALS');
  }

  const isMatch = await bcrypt.compare(input.password, user.passwordHash);
  if (!isMatch) {
    throw unauthorized('Invalid email or password', 'INVALID_CREDENTIALS');
  }

  user.lastLoginAt = new Date();
  await user.save();

  await logActivity({
    ownerId: user._id,
    action: 'auth.login',
    entityType: 'user',
    entityId: user._id,
    description: `Signed in as ${user.email}`,
  });

  const token = signAuthToken(String(user._id), user.tokenVersion);
  return { user: toPublicUser(user), token };
}

export async function getCurrentUser(userId: string): Promise<PublicUserDto> {
  const user = await UserModel.findById(userId).lean();
  if (!user) {
    throw notFound('User not found', 'USER_NOT_FOUND');
  }
  return toPublicUser(user as unknown as UserDocument);
}

export async function updateUserProfile(
  userId: string,
  input: UpdateProfileInput,
): Promise<PublicUserDto> {
  const user = await UserModel.findById(userId);
  if (!user) {
    throw notFound('User not found', 'USER_NOT_FOUND');
  }

  if (input.name !== undefined) {
    user.name = input.name;
  }
  if (input.timezone !== undefined) {
    user.timezone = input.timezone;
  }

  await user.save();

  await logActivity({
    ownerId: user._id,
    action: 'auth.profile_updated',
    entityType: 'user',
    entityId: user._id,
    description: 'Updated user profile settings',
    metadata: {
      updatedFields: Object.keys(input),
    },
  });

  return toPublicUser(user);
}

export async function changeUserPassword(
  userId: string,
  input: ChangePasswordInput,
): Promise<{ user: PublicUserDto; token: string }> {
  const user = await UserModel.findById(userId).select('+passwordHash');
  if (!user) {
    throw notFound('User not found', 'USER_NOT_FOUND');
  }

  const isCurrentValid = await bcrypt.compare(input.currentPassword, user.passwordHash);
  if (!isCurrentValid) {
    throw unauthorized('Current password is incorrect', 'INVALID_CURRENT_PASSWORD');
  }

  user.passwordHash = await bcrypt.hash(input.newPassword, BCRYPT_ROUNDS);
  user.tokenVersion += 1;
  await user.save();

  await logActivity({
    ownerId: user._id,
    action: 'auth.password_changed',
    entityType: 'user',
    entityId: user._id,
    description: 'Changed account password and rotated active sessions',
  });

  const token = signAuthToken(String(user._id), user.tokenVersion);
  return { user: toPublicUser(user), token };
}
