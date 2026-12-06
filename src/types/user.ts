/**
 * 사용자 (Users) 타입 정의
 */
import { z } from 'zod';
import { userSchema, userRoleSchema } from '../schemas/user';

export type UserRole = z.infer<typeof userRoleSchema>;
export type User = z.infer<typeof userSchema>;

/** createUser에 전달할 데이터 (id, createdAt 제외) */
export type CreateUserData = Omit<User, 'id' | 'createdAt'>;

