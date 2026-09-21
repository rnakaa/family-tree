import { z } from 'zod';
import { calendars, dateQualifiers, isRealDate } from './date-core.js';

export * from './date-core.js';

export const dateQualifierSchema = z.enum(dateQualifiers);
export const calendarSchema = z.enum(calendars);

export const ambiguousDateSchema = z
  .object({
    year: z.int().min(1).max(3000),
    month: z.int().min(1).max(12).optional(),
    day: z.int().min(1).max(31).optional(),
    qualifier: dateQualifierSchema.default('exact'),
    calendar: calendarSchema.default('gregorian'),
    text: z.string().max(120).optional(),
  })
  .refine((d) => d.day === undefined || d.month !== undefined, {
    message: '日が入っているのに月がありません',
    path: ['month'],
  })
  .refine(
    (d) => d.day === undefined || d.month === undefined || isRealDate(d.year, d.month, d.day),
    { message: '存在しない日付です', path: ['day'] },
  );
