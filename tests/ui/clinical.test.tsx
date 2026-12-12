import 'fake-indexeddb/auto'
import { fireEvent, render, screen } from '@testing-library/preact'
import { expect, test } from 'vitest'
import { openStore } from '../../src/store/db'
import { MediaImage } from '../../src/ui/MediaImage'
import { Ctx } from '../../src/ui/state'
import { renderApp } from '../helpers/ui'

const seed = async (store: any) => {
  await store.putCases('cases/im.csv', [{ id: 'CASE-acs-1', title: 'Chest pain at the market', text: 'A 58-year-old vendor has heavy chest pain.', media: [], file: 'cases/im.csv' }])
  await store.setCredits(new Map([['media/im/ecg-inferior-stemi.jpg', { file: 'media/im/ecg-inferior-stemi.jpg', title: 'Inferior STEMI', author: 'Dr X', license: 'CC BY-SA 4.0', licenseUrl: '', sourceUrl: 'https://commons.wikimedia.org/wiki/File:X.jpg', retrieved: '' }]]))
  await store.putMedia('media/im/ecg-inferior-stemi.jpg', 'sha', new Blob(['x'], { type: 'image/jpeg' }))
}
const start = async (chip: RegExp) => {
  fireEvent.click(await screen.findByRole('button', { name: /light day/i }))
  fireEvent.click(await screen.findByRole('button', { name: /custom session/i }))
  fireEvent.click(screen.getByRole('radio', { name: /choose topics/i }))
  fireEvent.click(screen.getByRole('checkbox', { name: chip }))
}

test('the image chip picks only image questions whose image is on the device', async () => {
  await renderApp({ bankFile: 'v11.csv', seed })
  await start(/image questions/i)
  expect(screen.getByText('Only 1 match, so this session will have 1.')).toBeTruthy()
})

test('an image question shows the image and its credit', async () => {
  await renderApp({ bankFile: 'v11.csv', seed })
  await start(/image questions/i)
  fireEvent.click(screen.getByRole('button', { name: /^start/i }))
  expect(await screen.findByRole('img', { name: /inferior stemi/i })).toBeTruthy()
  expect(screen.getByText(/Inferior STEMI — Dr X, CC BY-SA 4.0/)).toBeTruthy()
})

test('a case question shows the case text pinned above it', async () => {
  await renderApp({ bankFile: 'v11.csv', seed })
  await start(/case sets/i)
  fireEvent.click(screen.getByRole('button', { name: /^start/i }))
  expect(await screen.findByText('Chest pain at the market')).toBeTruthy()
  expect(screen.getByText('A 58-year-old vendor has heavy chest pain.')).toBeTruthy()
  expect(screen.getByText(/question 1 of 3/i)).toBeTruthy()
})

test('missing image shows a note instead of a broken picture', async () => {
  const store = await openStore('media-missing')
  const ctx: any = { store, data: { credits: new Map() } }
  render(<Ctx.Provider value={ctx}><MediaImage path="media/im/nope.jpg" /></Ctx.Provider>)
  expect(await screen.findByText('Image not available offline yet — sync once online.')).toBeTruthy()
})

test('an image question groups the image and the question into two panes', async () => {
  await renderApp({ bankFile: 'v11.csv', seed })
  await start(/image questions/i)
  fireEvent.click(screen.getByRole('button', { name: /^start/i }))
  const img = await screen.findByRole('img', { name: /inferior stemi/i })
  expect(img.closest('.quiz-panes.has-media .quiz-media')).toBeTruthy()
  expect(screen.getByTestId('stem').closest('.quiz-body')).toBeTruthy()
})

test('the enlarged image opens above everything, outside any scrolling pane', async () => {
  await renderApp({ bankFile: 'v11.csv', seed })
  await start(/image questions/i)
  fireEvent.click(screen.getByRole('button', { name: /^start/i }))
  fireEvent.click(await screen.findByRole('button', { name: /enlarge/i }))
  const dialog = await screen.findByRole('dialog')
  expect(dialog.parentElement).toBe(document.body)
})
