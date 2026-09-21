import { z } from 'zod';

export const uuidSchema = z.uuid();
export type Id = string;
