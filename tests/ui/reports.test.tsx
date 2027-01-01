import { fireEvent, screen, within } from '@testing-library/preact'
import { expect, test } from 'vitest'
import { renderApp } from '../helpers/ui'

test('the Bank lists your reports as open or fixed', async () => {
  await renderApp({
    initialRoute: 'bank',
    eventsFor: (b) => [
      { kind: 'flag', id: 'f1', at: '2026-12-10T01:00:00.000Z', device: 'phone', qid: b[0].id, note: 'B is also right' },
      { kind: 'flag', id: 'f2', at: '2026-12-11T01:00:00.000Z', device: 'phone', qid: b[1].id, note: 'Typo in stem' },
    ] as any,
    seed: async (store) => store.setFixes({ f1: { note: 'Answer key corrected', at: '2026-12-11' } }),
  })
  fireEvent.click(await screen.findByRole('button', { name: /my reports \(2\) · 1 open/i }))
  const list = await screen.findByRole('list', { name: /my reports/i })
  await within(list).findByText(/answer key corrected/i)
  const items = within(list).getAllByRole('listitem')
  expect(items[0].textContent).toMatch(/typo in stem/i)
  expect(items[0].textContent).toMatch(/open/i)
  expect(items[1].textContent).toMatch(/fixed/i)
  expect(items[1].textContent).toMatch(/answer key corrected/i)
})
