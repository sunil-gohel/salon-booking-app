import { Input } from './Input.jsx'

/**
 * Figma: Select. The phone's own list, in a field like Input: 48 high, chevron-down 20. For filters, categories and
 * every time in 15-minute steps. Takes the props of Input; the <option>s are the children.
 */
export const Select = (props) => <Input as="select" {...props} />
