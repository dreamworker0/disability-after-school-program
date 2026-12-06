import { z } from 'zod';
import { Timestamp } from 'firebase/firestore';

import { timestampSchema } from './common';

export const userRoleSchema = z.enum(['employee', 'admin', 'superAdmin']);

export const userSchema = z.object({
    id: z.string().catch(''),
    uid: z.string().optional().catch(''),
    name: z.string().catch('-'),
    email: z.string().catch(''),
    role: userRoleSchema.catch('employee'),
    organizationId: z.string().nullable().catch(null),
    organizationStatus: z.string().optional().catch(''),
    theme: z.enum(['light', 'dark']).optional().catch(undefined),
    status: z.enum(['active', 'disabled', 'on_leave', 'resigned']).optional().catch('active'),
    photoURL: z.string().optional().catch(''),
    phone: z.string().optional().catch(''),
    position: z.string().optional().catch(''),
    department: z.string().optional().catch(''),
    providerId: z.string().optional().catch(''),
    leaveReason: z.string().optional().catch(''),
    welcomeDismissed: z.boolean().optional().catch(undefined),
    createdAt: timestampSchema.optional().catch(undefined),
    disabledAt: timestampSchema.optional().catch(undefined),
    onLeaveAt: timestampSchema.optional().catch(undefined),
    resignedAt: timestampSchema.optional().catch(undefined),
    promotedAt: timestampSchema.optional().catch(undefined),
    fcmToken: z.string().optional().catch(''),
});

export type UserSchemaType = z.infer<typeof userSchema>;
