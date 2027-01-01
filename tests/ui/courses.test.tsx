import { fireEvent, screen, within } from '@testing-library/preact'
import { beforeEach, expect, test } from 'vitest'
import { parseLesson } from '../../src/course/parse'
import { lessonJson, SVG } from '../helpers/course'
import { renderApp } from '../helpers/ui'

beforeEach(() => localStorage.clear())
const pharm = () => lessonJson({ id: 'ans-receptors', course: 'pharmacology', kind: 'core', unit: 'Autonomic drugs', title: 'Autonomic receptors', steps: [...lessonJson().steps, { type: 'clinical', text: 'Beta-blockers can hide low blood sugar.' }] })
const seed = async (store: any) => {
  await store.putCourseFile('course/lessons/01.json', { lesson: parseLesson(JSON.stringify(lessonJson()), 'course/lessons/01.json').lesson })
  await store.putCourseFile('course/lessons/p01.json', { lesson: parseLesson(JSON.stringify(pharm()), 'course/lessons/p01.json').lesson })
  await store.putCourseFile('course/diagrams/wall.svg', { svg: SVG })
}

test('the courses screen has a tab for each course with lessons', async () => {
  await renderApp({ seed })
  fireEvent.click(await screen.findByRole('button', { name: /^courses/i }))
  const tabs = await screen.findByRole('tablist', { name: /courses/i })
  expect(within(tabs).getAllByRole('tab').map((t) => t.textContent)).toEqual(['Anatomy', 'Pharmacology'])
  fireEvent.click(within(tabs).getByRole('tab', { name: 'Pharmacology' }))
  expect(await screen.findByRole('heading', { name: 'Autonomic drugs' })).toBeTruthy()
  expect(screen.queryByRole('heading', { name: /anterior abdominal wall/i })).toBeNull()
})

test('a clinical step shows as an In the clinic box', async () => {
  await renderApp({ seed })
  fireEvent.click(await screen.findByRole('button', { name: /^courses/i }))
  fireEvent.click(within(await screen.findByRole('tablist', { name: /courses/i })).getByRole('tab', { name: 'Pharmacology' }))
  fireEvent.click(await screen.findByRole('button', { name: /open autonomic receptors/i }))
  for (let i = 0; i < 6; i++) fireEvent.click(screen.getByRole('button', { name: /^next$/i }))
  expect(await screen.findByText(/in the clinic/i)).toBeTruthy()
  expect(screen.getByText(/beta-blockers can hide low blood sugar/i)).toBeTruthy()
})
