import { Link } from 'react-router'

/** Figma: Logo, Type=Horizontal. The mark is the app icon itself. Leads to Home. The target is 48 high, the logo stays 32. */
export const Logo = () => (
  <Link to="/" className="-my-2 flex items-center gap-2 self-start rounded-sm py-2 outline-border-focus focused:outline-width-strong focused:outline-offset-2">
    <img src="/icons/icon.svg" alt="" className="size-8" />
    <span className="text-heading-h3">SalonBook</span>
  </Link>
)
