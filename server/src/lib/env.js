// Checked once, before the server starts: a forgotten value should stop the deploy, not the first customer.
// Only names are printed, never a value: logs are read by more people than settings are.
const ALWAYS = ['MONGODB_URI', 'JWT_ACCESS_SECRET', 'JWT_REFRESH_SECRET', 'BOOKING_LINK_SECRET', 'JOBS_SECRET', 'RAZORPAY_WEBHOOK_SECRET', 'CLIENT_URL']

/** @returns {string[]} what is wrong, empty = all good */
export function envProblems(env = process.env) {
  const payments = env.PAYMENT_PROVIDER || 'demo' // the same defaults as paymentProvider.js and email.js
  const email = env.EMAIL_TRANSPORT || 'log'
  const needed = [
    ...ALWAYS,
    ...(payments === 'razorpay' ? ['RAZORPAY_KEY_ID', 'RAZORPAY_KEY_SECRET'] : []),
    ...(email === 'resend' ? ['RESEND_API_KEY'] : []),
  ]
  return [
    ...needed.filter((name) => !env[name]?.trim()).map((name) => `${name} is missing`),
    ...(['demo', 'razorpay'].includes(payments) ? [] : ['PAYMENT_PROVIDER must be demo or razorpay']),
    ...(['log', 'resend'].includes(email) ? [] : ['EMAIL_TRANSPORT must be log or resend']),
  ]
}
