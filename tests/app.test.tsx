import 'fake-indexeddb/auto'
import { render, screen } from '@testing-library/preact'
import { expect, test } from 'vitest'
import App from '../src/app'

test('renders app header', () => {
  render(<App />)
  expect(screen.getByText('Exam Bank')).toBeTruthy()
})
