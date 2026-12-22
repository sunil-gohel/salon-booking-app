import { NavLink } from 'react-router'

/** Figma: NavItem. NavLink sets aria-current="page" by itself. */
export function NavItem({ to, end, icon: Icon, children, ...rest }) {
  return (
    <NavLink
      to={to}
      end={end}
      className={({ isActive }) => `flex min-h-[2.75rem] items-center gap-3 rounded-md px-3 text-body-strong outline-border-focus focused:outline-width-strong focused:outline-offset-2 ${isActive ? 'bg-brand-primary-muted text-text-brand' : 'hovered:bg-bg-subtle'}`}
      {...rest}
    >
      <Icon aria-hidden="true" className="size-icon-md shrink-0" />
      {children}
    </NavLink>
  )
}
