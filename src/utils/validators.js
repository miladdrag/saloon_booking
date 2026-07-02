const { z } = require('zod');

const username = z.string().min(3).max(32).regex(/^[a-zA-Z0-9_.؀-ۿ-]+$/, 'نام کاربری نامعتبر');
const password = z.string().min(8).max(128);
const strongPassword = z.string().min(10).max(128)
  .refine(v => /[A-Z]/.test(v), 'حداقل یک حرف بزرگ لازمه')
  .refine(v => /[a-z]/.test(v), 'حداقل یک حرف کوچک لازمه')
  .refine(v => /[0-9]/.test(v), 'حداقل یک عدد لازمه')
  .refine(v => /[^A-Za-z0-9]/.test(v), 'حداقل یک کاراکتر خاص لازمه');

const loginSchema = z.object({
  username: z.string().min(1).max(64),
  password: z.string().min(1).max(128),
});

const changePasswordSchema = z.object({
  current_password: z.string().min(1),
  new_password: strongPassword,
});

const createUserSchema = z.object({
  username,
  full_name: z.string().min(1).max(64).optional(),
  password: strongPassword,
  role: z.enum(['admin', 'manager', 'viewer']),
});

const updateUserSchema = z.object({
  full_name: z.string().min(1).max(64).optional(),
  role: z.enum(['admin', 'manager', 'viewer']).optional(),
  active: z.boolean().optional(),
  password: strongPassword.optional(),
});

const bookingSchema = z.object({
  hall_id: z.number().int().positive(),
  customer_id: z.number().int().positive().optional().nullable(),
  customer_name: z.string().min(1).max(128),
  phone: z.string().max(32).optional().nullable(),
  organization: z.string().max(128).optional().nullable(),
  attendees: z.number().int().positive().max(10000).optional().nullable(),
  price: z.number().int().nonnegative().default(0),
  notes: z.string().max(1000).optional().nullable(),
  start_at: z.number().int().positive(),
  end_at: z.number().int().positive(),
}).refine(d => d.end_at > d.start_at, { message: 'پایان باید بعد از شروع باشه' });

const recurringSchema = z.object({
  hall_id: z.number().int().positive(),
  customer_id: z.number().int().positive().optional().nullable(),
  customer_name: z.string().min(1).max(128),
  phone: z.string().max(32).optional().nullable(),
  organization: z.string().max(128).optional().nullable(),
  attendees: z.number().int().positive().max(10000).optional().nullable(),
  price: z.number().int().nonnegative().default(0),
  notes: z.string().max(1000).optional().nullable(),
  day_of_week: z.number().int().min(0).max(6),
  start_minute: z.number().int().min(0).max(1439),
  end_minute: z.number().int().min(1).max(1440).optional(),
  session_count: z.number().int().min(1).max(20).optional().default(1),
  session_duration_minutes: z.number().int().min(15).max(720).optional().nullable(),
  valid_from: z.number().int().positive(),
  valid_to: z.number().int().positive(),
}).refine(d => {
  if (d.session_duration_minutes) {
    const endMin = d.start_minute + (d.session_count || 1) * d.session_duration_minutes;
    return endMin > d.start_minute && endMin <= 1440;
  }
  return d.end_minute != null && d.end_minute > d.start_minute;
}, { message: 'پایان باید بعد از شروع باشه' })
  .refine(d => d.valid_to > d.valid_from, { message: 'تاریخ پایان باید بعد از شروع باشه' });

module.exports = {
  loginSchema, changePasswordSchema, createUserSchema, updateUserSchema,
  bookingSchema, recurringSchema,
};
