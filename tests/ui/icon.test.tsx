import { render } from '@testing-library/preact'
import { describe, expect, it } from 'vitest'
import { Icon, ICON_NAMES } from '../../src/ui/Icon'

describe('Icon', () => {
  it('is decorative by default', () => {
    const { container } = render(<Icon name="study" />)
    expect(container.querySelector('svg')?.getAttribute('aria-hidden')).toBe('true')
  })
  it('is labelled when given a label', () => {
    const { getByRole } = render(<Icon name="check" label="Done" />)
    expect(getByRole('img', { name: 'Done' })).toBeTruthy()
  })
  it('draws every icon', () => {
    expect(ICON_NAMES.length).toBe(20)
    for (const n of ICON_NAMES) {
      const { container } = render(<Icon name={n} />)
      expect(container.querySelector('svg')!.innerHTML.length, n).toBeGreaterThan(10)
    }
  })
})
