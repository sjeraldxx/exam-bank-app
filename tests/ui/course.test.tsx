import { fireEvent, screen, waitFor, within } from '@testing-library/preact'
import { expect, test } from 'vitest'
import { parseLesson } from '../../src/course/parse'
import { lessonJson, SVG } from '../helpers/course'
import { renderApp } from '../helpers/ui'

const click = (name: string | RegExp) => fireEvent.click(screen.getByRole('button', { name }))
const seedCourse = async (store: any) => {
  await store.putCourseFile('course/lessons/01.json', { lesson: parseLesson(JSON.stringify(lessonJson()), 'course/lessons/01.json').lesson })
  await store.putCourseFile('course/diagrams/wall.svg', { svg: SVG })
}
const openLesson = async () => {
  fireEvent.click(await screen.findByRole('button', { name: /anatomy course/i }))
  await screen.findByRole('heading', { name: /anatomy course/i })
  click(/start: layers of the anterior abdominal wall/i)
  await screen.findByRole('heading', { name: /layers of the anterior abdominal wall/i })
}

test('the Study card points to the next lesson, or explains that lessons come with sync', async () => {
  await renderApp({ seed: seedCourse })
  const card = await screen.findByRole('button', { name: /anatomy course/i })
  expect(card.textContent).toMatch(/next: layers of the anterior abdominal wall/i)
})

test('with no lessons, the course says they arrive when you sync', async () => {
  await renderApp()
  fireEvent.click(await screen.findByRole('button', { name: /anatomy course/i }))
  expect(await screen.findByText(/lessons arrive when you sync/i)).toBeTruthy()
})

test('a lesson goes step by step, hides and reveals labels, and resumes where you left', async () => {
  const { store } = await renderApp({ seed: seedCourse })
  await openLesson()
  expect(screen.getByText(/name the layers from skin to peritoneum/i)).toBeTruthy()
  click(/^hide labels$/i)
  const fig = screen.getByRole('img', { name: /layers/i })
  await waitFor(() => expect(fig.querySelector('[data-label="eo"]')!.getAttribute('class')).toMatch(/hidden/))
  click(/^show external oblique$/i)
  await waitFor(() => expect(fig.querySelector('[data-label="eo"]')!.getAttribute('class')).not.toMatch(/hidden/))
  click(/^next$/i)
  expect(await screen.findByText(/skin first/i)).toBeTruthy()
  click(/^next part$/i)
  expect(screen.getByText(/then external oblique/i)).toBeTruthy()
  click(/^next$/i)
  expect(await screen.findAllByRole('button', { name: /tap to reveal/i })).toHaveLength(2)
  click(/leave lesson/i)
  await screen.findByRole('heading', { name: /anatomy course/i })
  fireEvent.click(await screen.findByRole('button', { name: /continue: layers of the anterior abdominal wall/i }))
  expect(await screen.findAllByRole('button', { name: /tap to reveal/i })).toHaveLength(2)
  await waitFor(async () => expect((await store.getEvents()).filter((e) => e.kind === 'lessonstep').at(-1)).toMatchObject({ lessonId: 'wall-layers', step: 2 }))
})

test('finishing a lesson runs its recall items; typed aliases match and self-grades are saved', async () => {
  const { store } = await renderApp({ seed: seedCourse })
  await openLesson()
  for (let i = 0; i < 5; i++) click(/^next$/i)
  click(/finish lesson/i)
  const item = await screen.findByRole('region', { name: /recall 1 of 4/i })
  expect(within(item).getByText(/what is the highlighted structure/i)).toBeTruthy()
  fireEvent.input(within(item).getByLabelText(/your answer/i), { target: { value: 'external oblique muscle' } })
  click(/^check$/i)
  expect(await screen.findByText(/matches/i)).toBeTruthy()
  click(/^got it$/i)
  await screen.findByRole('region', { name: /recall 2 of 4/i })
  click(/show answer/i)
  click(/^forgot$/i)
  await screen.findByRole('region', { name: /recall 3 of 4/i })
  const evs = await store.getEvents()
  expect(evs.find((e) => e.kind === 'lessondone')).toMatchObject({ lessonId: 'wall-layers' })
  const recalls = evs.filter((e) => e.kind === 'recall')
  expect(recalls).toHaveLength(2)
  expect(recalls).toEqual(expect.arrayContaining([
    expect.objectContaining({ itemId: 'wall-layers/i1', rating: 'good' }),
    expect.objectContaining({ itemId: 'wall-layers/i2', rating: 'again' }),
  ]))
})

test('an order item is answered by tapping the entries in order', async () => {
  await renderApp({ seed: seedCourse })
  await openLesson()
  for (let i = 0; i < 5; i++) click(/^next$/i)
  click(/finish lesson/i)
  for (let i = 0; i < 2; i++) { await screen.findByRole('region', { name: new RegExp(`recall ${i + 1} of 4`, 'i') }); click(/show answer/i); click(/^got it$/i) }
  await screen.findByRole('region', { name: /recall 3 of 4/i })
  for (const name of ['Skin', 'External oblique', 'Internal oblique']) click(new RegExp(`^${name}$`))
  expect(await screen.findByText(/right order/i)).toBeTruthy()
})

test('a lesson opens at the step last seen on another device', async () => {
  await renderApp({ seed: seedCourse, events: [{ kind: 'lessonstep', id: 'other-1', at: '2026-12-11T10:00:00.000Z', device: 'ipad', lessonId: 'wall-layers', step: 3 } as any] })
  fireEvent.click(await screen.findByRole('button', { name: /anatomy course/i }))
  fireEvent.click(await screen.findByRole('button', { name: /continue: layers of the anterior abdominal wall/i }))
  expect(await screen.findByLabelText(/step 4 of 6/i)).toBeTruthy()
  expect(screen.getByText(/hands in pockets/i)).toBeTruthy()
})

test('a table-cell item accepts its short aliases and still rejects the other row', async () => {
  const j: any = lessonJson()
  j.items[3] = { ...j.items[3], aliases: ['up medially'] }
  await renderApp({ seed: async (store: any) => {
    await store.putCourseFile('course/lessons/01.json', { lesson: parseLesson(JSON.stringify(j), 'course/lessons/01.json').lesson })
    await store.putCourseFile('course/diagrams/wall.svg', { svg: SVG })
  } })
  await openLesson()
  for (let i = 0; i < 5; i++) click(/^next$/i)
  click(/finish lesson/i)
  for (let i = 0; i < 3; i++) {
    await screen.findByRole('region', { name: new RegExp(`recall ${i + 1} of 4`, 'i') })
    if (i === 2) for (const name of ['Skin', 'External oblique', 'Internal oblique']) click(new RegExp(`^${name}$`))
    else click(/show answer/i)
    click(/^got it$/i)
  }
  const item = await screen.findByRole('region', { name: /recall 4 of 4/i })
  const box = within(item).getByLabelText(/your answer/i)
  fireEvent.input(box, { target: { value: 'up medially' } })
  click(/^check$/i)
  expect(await within(item).findByText(/^matches$/i)).toBeTruthy()
  fireEvent.input(box, { target: { value: 'down and medially' } })
  click(/^check$/i)
  expect(await within(item).findByText(/doesn't match/i)).toBeTruthy()
})
