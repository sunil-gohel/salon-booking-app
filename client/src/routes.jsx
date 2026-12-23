// All pages. Each one is its own file in the build (lazy), so a customer on slow 4G
// never downloads the owner dashboard.
const page = (path, load) => ({ path, lazy: load, HydrateFallback: () => null })

export const routes = [
  page('/', () => import('./pages/HomePage.jsx')), // C1
  page('/s/:slug', () => import('./pages/SalonPage.jsx')), // C2
  page('/s/:slug/book', () => import('./pages/BookPage.jsx')), // C3–C7
  page('/m/:token', () => import('./pages/ManagePage.jsx')), // C8–C10
  page('/owner/login', () => import('./pages/OwnerLoginPage.jsx')), // O1
  page('/owner/signup', () => import('./pages/OwnerLoginPage.jsx')), // O1
  page('/owner/forgot-password', () => import('./pages/ForgotPasswordPage.jsx')), // O1
  page('/owner/reset-password', () => import('./pages/ResetPasswordPage.jsx')), // O1
  {
    ...page('/owner', () => import('./pages/OwnerLayout.jsx')), // checks the login once for all pages below
    children: [
      { ...page(undefined, () => import('./pages/OwnerTodayPage.jsx')), index: true }, // O3, O4, O5
      page('services', () => import('./pages/OwnerServicesPage.jsx')), // O7
      page('staff', () => import('./pages/OwnerStaffPage.jsx')), // O8
      page('bookings', () => import('./pages/OwnerBookingsPage.jsx')), // O6
      page('settings', () => import('./pages/OwnerSettingsPage.jsx')), // O9
      page('share', () => import('./pages/OwnerSharePage.jsx')), // O10
      page('setup', () => import('./pages/OwnerSetupPage.jsx')), // O2
    ],
  },
  // Vite replaces DEV with false in the build, so this page and its import are dropped there.
  ...(import.meta.env.DEV ? [page('/dev/components', () => import('./pages/DevComponentsPage.jsx'))] : []),
  page('*', () => import('./pages/NotFoundPage.jsx')),
]
