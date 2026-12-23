import { ButtonLink } from './Button.jsx'

// setupGaps of the API → what to do, and the step of O2 where it is done.
const TO_DO = {
  openingHours: ['Set your opening hours', 1],
  services: ['Add a service that is shown online', 2],
  staff: ['Add a stylist whose hours and services can be booked', 3],
}

/** What is missing before customers can book, each with its step of the setup (O10). @param {string[]} gaps */
export const SetupToDo = ({ gaps }) => (
  <ul className="flex flex-col items-start gap-1">
    {Object.keys(TO_DO).filter((gap) => gaps.includes(gap)).map((gap) => (
      <li key={gap}><ButtonLink variant="ghost" className="text-left" to={`/owner/setup?step=${TO_DO[gap][1]}`}>{TO_DO[gap][0]}</ButtonLink></li>
    ))}
  </ul>
)
