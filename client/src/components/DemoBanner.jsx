import { useOutletContext } from 'react-router'
import { Banner } from './Banner.jsx'

/** The first thing in the content of C2 to C7 of the demo salon. Cannot be closed. Figma: "C7 · Demo salon". */
export const DemoBanner = ({ salon }) => (salon.isDemo ? <Banner title="Demo salon" message="Don't enter real details. Everything resets every night." /> : null)

/** The same on every owner page. Figma: "O3 · Demo salon". */
export const OwnerDemoBanner = () => <DemoBanner salon={useOutletContext().salon} />

/** Why something is switched off: the server refuses it too (DEMO_LOCKED). */
export const SHARED = 'Everybody shares the demo salon, so'
