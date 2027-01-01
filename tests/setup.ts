import { cleanup } from '@testing-library/preact'
import { afterAll, afterEach } from 'vitest'
afterEach(() => cleanup())
// Let Preact's pending after-paint timers (35 ms) run before the test environment is torn down; otherwise one can
// fire after jsdom is gone and fail the run with "cancelAnimationFrame is not defined".
afterAll(() => new Promise((r) => setTimeout(r, 100)))

// fake-indexeddb returns blobs as plain objects, which Node's createObjectURL rejects
;(URL as any).createObjectURL = () => 'blob:test'
;(URL as any).revokeObjectURL = () => {}
