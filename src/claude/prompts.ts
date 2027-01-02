import { HEADER } from '../csv/bank'
import { SUBJECTS } from '../domain/config'
import { LETTERS, type Letter, type Question } from '../domain/types'

function block(q: Question): string[] {
  return [
    `Subject: ${SUBJECTS[q.subject]?.name ?? q.subject} · Topic: ${q.topic}`,
    `Question: ${q.stem}`,
    ...LETTERS.filter((l) => q.options[l]).map((l) => `${l}. ${q.options[l]}`),
    `Keyed answer: ${q.answer}. ${q.options[q.answer]}`,
    `Explanation in my bank: ${q.explanation}`,
  ]
}

/** Ask Claude to explain a question, aimed at the option the student picked. */
export function explainPrompt(q: Question, chosen?: Letter | null): string {
  const pick = chosen && chosen !== q.answer
    ? `I chose ${chosen}. ${q.options[chosen]}. Explain why that is wrong and what in the stem should have pointed me to ${q.answer}.`
    : chosen === q.answer
      ? 'I got it right, but I want to understand it more deeply so I can handle a harder version.'
      : chosen === null ? 'I ran out of time on this one.' : 'I am studying this question and want to understand it well.'
  return [
    "I'm a Philippine medical student reviewing for my comprehensive exams and the PLE. Help me with this question from my question bank.",
    '',
    ...block(q),
    '',
    pick,
    'Then explain the concept in a different way from the explanation above (a mechanism, a picture or a simple analogy), give me one memory trick, and list the look-alike answers I should be able to tell apart.',
    'If you think the keyed answer or the explanation is wrong or out of date, say so plainly and tell me why.',
  ].join('\n')
}

/** Ask Claude for new questions on the same concept, written as rows the bank can import. */
export function moreLikePrompt(q: Question, n = 3): string {
  return [
    `Write ${n} new PLE-style multiple-choice questions that test the same concept as the question below, from different angles (a clinical vignette, a mechanism, and a "most appropriate next step" or comparison). Do not reuse its stem or its exact answer.`,
    '',
    ...block(q),
    '',
    'Rules: 4 options (A–D), one best answer, options of similar length and form, no "all of the above", plausible distractors, and an explanation for every item.',
    `Give them as CSV rows for my Exam Bank with this header, leaving id empty and verified as N:`,
    HEADER.join(','),
    `Use subject ${q.subject}, course "${q.course}", topic "${q.topic}". Put why_wrong as "B: reason | C: reason | D: reason" for the wrong letters, and a one-line memory hook in hook.`,
  ].join('\n')
}

export async function copyText(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text)
    return true
  } catch {
    return false
  }
}

/** Explain a passage selected in a note. */
export function passagePrompt(noteName: string, page: number, text: string): string {
  return [
    "I'm a Philippine medical student reviewing for my comprehensive exams and the PLE. Explain this passage from my notes.",
    '',
    `From: ${noteName}, page ${page}`,
    `"""${text.trim()}"""`,
    '',
    'Explain it simply first, then at board-exam depth: the mechanism, how it shows up clinically, and the look-alikes it is usually confused with. End with one memory trick and two quick self-test questions (answers after).',
    'If anything in the passage is outdated or wrong, say so.',
  ].join('\n')
}

/** Turn pages of a note into PLE questions the bank can import. */
export function notesQuizPrompt(noteName: string, from: number, to: number, pages: string[], n: number, subject?: string): string {
  const body = pages.map((t, i) => `--- Page ${from + i} ---\n${t.trim()}`).join('\n\n')
  return [
    `Write ${n} PLE-style multiple-choice questions from the pages of my notes below (${noteName}, page${from === to ? ` ${from}` : `s ${from}–${to}`}). Test understanding and application, not word-for-word recall: mostly clinical vignettes and "best next step" or mechanism questions, a few recall items for key facts.`,
    'Use only facts supported by these pages. If the pages are too thin for that many good questions, write fewer and say so.',
    'Rules: 4 options (A–D), one best answer, options of similar length and form, no "all of the above", plausible distractors, and an explanation for every item.',
    `Give them as CSV rows for my Exam Bank with this header, leaving id empty and verified as N${subject ? `, using subject ${subject}` : ''}:`,
    HEADER.join(','),
    'Put why_wrong as "B: reason | C: reason | D: reason" for the wrong letters, a one-line memory hook in hook, and the note name and page in source.',
    'Put the whole CSV, header included, in one code block so I can paste it into Add questions.',
    '',
    body,
  ].join('\n')
}

/** Asks Claude to check an explanation written in the student's own words. */
export function teachBackPrompt(q: Question, text: string): string {
  return [
    'I am a medical student practicing "teach it back". Check my explanation of the idea behind this question.',
    'Say what I got right, correct anything wrong or missing in a few lines, and give one follow-up question that tests the same idea from another angle.',
    '',
    `Question: ${q.stem}`,
    `Answer: ${q.options[q.answer]}`,
    `Explanation from my bank: ${q.explanation}`,
    '',
    `My explanation: ${text}`,
  ].join('\n')
}
