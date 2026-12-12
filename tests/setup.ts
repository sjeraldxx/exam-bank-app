import { cleanup } from '@testing-library/preact'
import { afterEach } from 'vitest'
afterEach(() => cleanup())

// fake-indexeddb returns blobs as plain objects, which Node's createObjectURL rejects
;(URL as any).createObjectURL = () => 'blob:test'
;(URL as any).revokeObjectURL = () => {}
