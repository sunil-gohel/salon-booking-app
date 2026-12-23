// O9: the booking rules in words.
const plural = (n, word) => `${n} ${word}${n === 1 ? '' : 's'}`

export const cancelText = (hours) => (hours ? `${plural(hours, 'hour')} before the visit` : 'Until the visit starts')
export const windowText = (days) => `${plural(days, 'day')} ahead`

/** The choices for a rule, with the one that is set now even if it is an unusual one. */
export const choicesWith = (list, now) => [...new Set([...list, now])].sort((a, b) => a - b)
export const CANCEL_HOURS = [0, 1, 2, 4, 6, 12, 24, 48]
export const WINDOW_DAYS = [7, 14, 21, 30, 45, 60]

export const addressLine = ({ line, area, city } = {}) => [line, area, city].filter(Boolean).join(', ')
