// Small pieces reused by several models (docs/06 §2 conventions).

// Weekly clock times in the salon's local time, e.g. "10:00".
export const clockTime = {
  type: String,
  required: true,
  match: [/^([01]\d|2[0-3]):[0-5]\d$/, 'Use HH:mm, e.g. "10:00"'],
}

// Calendar dates in the salon's local time, e.g. "2026-12-15".
export const localDate = {
  type: String,
  required: true,
  match: [/^\d{4}-\d{2}-\d{2}$/, 'Use YYYY-MM-DD'],
}

export const weekday = { type: Number, required: true, min: 0, max: 6 } // 0 = Sunday

// Money is always whole paise (71900 = ₹719), never a float.
export const paise = {
  type: Number,
  min: 0,
  validate: { validator: Number.isInteger, message: 'Money must be whole paise' },
}
