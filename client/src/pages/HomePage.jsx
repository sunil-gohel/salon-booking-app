// C1 · Home. For people who look at the project: both sides of the product are one tap away.
// Never a list of salons: a stranger's salon must not show up here. Notes: docs/figma-notes-c1.md
import { Bell, Clock, Share2, Users } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { useNavigate } from 'react-router'
import { Banner } from '../components/Banner.jsx'
import { Button, ButtonLink } from '../components/Button.jsx'
import { Logo } from '../components/Logo.jsx'
import { api } from '../lib/api.js'
import { SLOW_AFTER } from '../lib/salon.js'

const DEMO_SALON = '/s/glow-unisex' // the server makes it: seed/glowUnisex.js
const STEPS = [
  ['Book a visit', 'Choose any service and time in the demo salon.'],
  ['Open the dashboard', 'You are logged in as the owner with one tap.'],
  ['Find your booking', 'It is on Today or in Bookings. Move it, or cancel it.'],
]
const FACTS = [
  [Clock, 'No double bookings', 'A time is held for 10 minutes while the customer pays.'],
  [Share2, 'One link, no login', 'Customers book and change a visit from a link.'],
  [Bell, 'Live for the owner', 'New bookings show up without a reload.'],
  [Users, 'Made for walk-ins too', 'The owner adds them in a few taps, in the same calendar.'],
]

// One column of at most 560; from 1440 content 1200 wide. The background goes to the edges.
const COLUMN = 'mx-auto w-full max-w-customer px-4 desktop:max-w-[75rem] desktop:px-0'
const Section = ({ title, className, children }) => (
  <section className={className}>
    <div className={`${COLUMN} flex flex-col gap-5 py-10 desktop:gap-8 desktop:py-16`}>
      <h2 className="text-heading-h1">{title}</h2>
      {children}
    </div>
  </section>
)

/** One tap into the demo salon as its owner. There is no password, so there is none on this page either. */
function Actions() {
  const navigate = useNavigate()
  const sending = useRef(false)
  const problem = useRef(null)
  const [busy, setBusy] = useState(false)
  const [slow, setSlow] = useState(false)
  const [error, setError] = useState(null)
  useEffect(() => { if (error) problem.current.focus() }, [error])

  async function openDashboard() {
    if (sending.current) return
    sending.current = true
    setBusy(true)
    setError(null)
    const timer = setTimeout(() => setSlow(true), SLOW_AFTER) // a free server sleeps when nobody is here
    try {
      await api.post('/auth/demo')
      navigate('/owner')
    } catch (err) {
      setError(err.code === 'RATE_LIMITED' ? err.message : 'Check your internet and try again.')
      setBusy(false)
    } finally {
      sending.current = false
      clearTimeout(timer)
      setSlow(false)
    }
  }

  return (
    <div className="flex flex-col gap-4 desktop:gap-3">
      {error && <Banner variant="error" title="Could not open the demo" message={error} titleRef={problem} />}
      <ButtonLink to={DEMO_SALON}>Book as a customer</ButtonLink>
      <Button variant="secondary" loading={busy} loadingLabel="Opening the dashboard…" onClick={openDashboard}>Open the owner dashboard</Button>
      {slow && <Banner title="Waking up the server" message="It sleeps when nobody is here. This can take a minute." />}
      <p className="text-caption text-text-secondary">Both open the same demo salon. No sign up, no real money.</p>
    </div>
  )
}

const FRAME = 'overflow-hidden rounded-lg border border-border-default bg-bg-surface'
/** Pictures of the running app with the data of the demo salon. A phone never loads the wide one. */
const Screens = () => (
  <div className="flex gap-4 desktop:relative desktop:h-[31.25rem] desktop:w-[44.75rem] desktop:shrink-0">
    <div className={`${FRAME} aspect-[156/300] flex-1 desktop:absolute desktop:top-[6.25rem] desktop:right-0 desktop:z-10 desktop:aspect-[190/376] desktop:w-[11.875rem] desktop:shadow-toast`}>
      <img
        src="/screens/date-time-512.webp" srcSet="/screens/date-time-320.webp 320w, /screens/date-time-512.webp 512w" sizes="(min-width: 1440px) 190px, (min-width: 592px) 272px, 45vw"
        width="512" height="984" className="size-full object-cover object-top"
        alt="Booking page on a phone: the customer picks a day and a free time"
      />
    </div>
    <div className={`${FRAME} aspect-[156/300] flex-1 desktop:absolute desktop:top-0 desktop:left-0 desktop:aspect-[660/413] desktop:w-[41.25rem]`}>
      <picture>
        <source media="(min-width: 1440px)" srcSet="/screens/today-wide.webp" width="1320" height="826" />
        <img
          src="/screens/today-512.webp" srcSet="/screens/today-320.webp 320w, /screens/today-512.webp 512w" sizes="(min-width: 592px) 272px, 45vw"
          width="512" height="984" className="size-full object-cover object-top"
          alt="Today in the owner dashboard: how many bookings, who is waiting and who is in the chair"
        />
      </picture>
    </div>
  </div>
)

const External = ({ href, children }) => (
  <ButtonLink variant="ghost" href={href} target="_blank" rel="noreferrer"><span>{children}<span className="sr-only"> (opens in a new tab)</span></span></ButtonLink>
)

export function Component() {
  return (
    <>
      <header className="bg-bg-surface">
        <div className={`${COLUMN} flex items-center justify-between py-3`}>
          <div className="flex"><Logo /></div>
          <ButtonLink variant="ghost" to="/owner/login">Log in</ButtonLink>
        </div>
      </header>
      <main>
        <div className={`${COLUMN} flex flex-col gap-4 pt-8 desktop:flex-row desktop:items-center desktop:gap-16 desktop:py-16`}>
          <div className="flex flex-col gap-4 desktop:w-[26.25rem] desktop:gap-6">
            <h1 className="text-display">Online booking for small salons</h1>
            <p className="text-body-large text-text-secondary">Customers pick a service, a stylist and a time from one link. The salon sees it on Today at once.</p>
            <Actions />
          </div>
          <div className="pt-4 desktop:pt-0"><Screens /></div>
        </div>
        <Section title="Try it in 3 steps" className="desktop:bg-bg-surface">
          <ol className="flex flex-col gap-5 desktop:flex-row desktop:gap-8">
            {STEPS.map(([title, text], i) => (
              <li key={title} className="flex flex-1 gap-3">
                <span aria-hidden="true" className="flex size-8 shrink-0 items-center justify-center rounded-full bg-brand-primary-subtle text-body-strong text-brand-primary">{i + 1}</span>
                <div className="flex flex-col gap-1">
                  <h3 className="text-heading-h3">{title}</h3>
                  <p className="text-text-secondary">{text}</p>
                </div>
              </li>
            ))}
          </ol>
        </Section>
        <Section title="What it does" className="bg-bg-surface desktop:bg-transparent">
          <ul className="flex flex-col gap-5 desktop:flex-row desktop:gap-8">
            {FACTS.map(([Icon, title, text]) => (
              <li key={title} className="flex flex-1 gap-3">
                <Icon aria-hidden="true" className="size-icon-lg shrink-0 text-brand-primary" />
                <div className="flex flex-col gap-1">
                  <h3 className="text-body-strong">{title}</h3>
                  <p className="text-text-secondary">{text}</p>
                </div>
              </li>
            ))}
          </ul>
        </Section>
        <section className="desktop:bg-brand-primary-subtle">
          <div className={`${COLUMN} flex flex-col gap-4 py-10 desktop:flex-row desktop:items-center desktop:justify-between desktop:gap-8`}>
            <div className="flex flex-col gap-1">
              <h2 className="text-heading-h2">Run a salon?</h2>
              <p className="text-text-secondary">Set up your own booking link in about 5 minutes. Free.</p>
            </div>
            <ButtonLink variant="secondary" to="/owner/signup">Create your salon</ButtonLink>
          </div>
        </section>
      </main>
      <footer className="bg-bg-surface">
        <div className={`${COLUMN} flex flex-col gap-2 py-6 desktop:flex-row desktop:items-center desktop:gap-4`}>
          <div className="flex flex-1 flex-col gap-1">
            <p>Designed and built by Sunil Gohel</p>
            <p className="text-caption text-text-secondary">A portfolio project. Payments are not real.</p>
          </div>
          <div className="-ml-6 flex gap-2 desktop:ml-0 desktop:gap-4">
            <External href="https://github.com/sunil-gohel/salon-booking-app">GitHub</External>
            <External href="https://www.linkedin.com/in/sunil-gohel-9949ba147/">LinkedIn</External>
          </div>
        </div>
      </footer>
    </>
  )
}
