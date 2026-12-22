import { configure } from '@testing-library/react'
import { cleanup } from '@testing-library/react'
import { afterEach } from 'vitest'

afterEach(cleanup)

// Pages load lazily; on a busy machine the first one takes longer than the default 1 second.
configure({ asyncUtilTimeout: 4000 })
