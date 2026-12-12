import { localDate } from '../domain/config'
import { seedIndex, slotOf } from './greeting'

export type QuoteTag = 'general' | 'morning' | 'afternoon' | 'evening' | 'late' | 'comeback'
export interface Quote { text: string; author?: string; tags: QuoteTag[] }

const g = (text: string, ...tags: QuoteTag[]): Quote => ({ text, tags: tags.length ? tags : ['general'] })
const pd = (text: string, author: string, ...tags: QuoteTag[]): Quote => ({ text, author, tags: tags.length ? tags : ['general'] })

// Original lines written for this app, plus public-domain quotes from historical figures.
export const QUOTES: Quote[] = [
  // general
  g('One question at a time. That is how every doctor you admire got there.'),
  g('Consistency beats cramming. Today’s 20 questions are tomorrow’s easy recall.'),
  g('Every wrong answer here is one you won’t get wrong on the wards.'),
  g('You don’t have to be fast. You have to keep showing up.'),
  g('Small sessions, every day, add up to a licensure exam passed.'),
  g('Your future patients are counting on the reviewing you do today.'),
  g('Mastery is just repetition that stopped feeling hard.'),
  g('A missed question is a lesson with your name on it.'),
  g('Read the explanation, not just the answer. That’s where the learning lives.'),
  g('Confused between two topics? That’s exactly where the next level starts.'),
  g('Progress is quiet. Trust it anyway.'),
  g('The PLE is a marathon you train for one day at a time.'),
  g('Be proud of the reviewing nobody sees.'),
  g('Weak spots are just strong spots that haven’t had their turn yet.'),
  g('You already know more than you did last week. Check your Progress tab.'),
  g('Think like the clinician you’re becoming: what’s most likely, what’s most dangerous?'),
  g('Ten focused minutes beat an hour of scrolling through notes.'),
  g('Doubt is normal. Keep answering anyway.'),
  g('Learn it once, review it often, own it forever.'),
  g('Second year is the foundation. Build it solid.'),
  g('Take the hard question. It’s the one that teaches.'),
  g('Every expert was once a student who refused to quit.'),
  g('Clerkship-you will thank today-you.'),
  g('Accuracy first. Speed comes on its own.'),
  g('You’re not behind. You’re exactly where your effort has brought you, and that’s moving.'),
  g('Tiny daily wins make a confident doctor.'),
  g('Understanding beats memorizing. Ask yourself why the right answer is right.'),
  g('The question bank is your sparring partner. Train hard here so the real exam feels familiar.'),
  // morning
  g('Fresh mind, fresh start. Begin with your due reviews.', 'morning'),
  g('Morning questions stick. Let’s get a few in before the day gets busy.', 'morning'),
  g('Coffee, then one session. You’ve got this.', 'morning'),
  g('A good morning is one question better than yesterday.', 'morning'),
  g('Start small: just the first five. Momentum handles the rest.', 'morning'),
  g('Today’s goal is a promise to yourself. Make it a kind one.', 'morning'),
  // afternoon
  g('Afternoon slump? A quick ten-question round wakes the brain up.', 'afternoon'),
  g('Halfway through the day. Halfway to your goal?', 'afternoon'),
  g('Between classes is the perfect time for a few reviews.', 'afternoon'),
  g('Turn idle minutes into answered questions.', 'afternoon'),
  g('Keep the streak warm. Even a light session counts.', 'afternoon'),
  g('The afternoon is long. Your attention span doesn’t have to be.', 'afternoon'),
  // evening
  g('Evening review locks in what you learned today.', 'evening'),
  g('One last session, then rest. You earned it.', 'evening'),
  g('Look back on today: what did you finally understand?', 'evening'),
  g('Revisit what you missed today while it’s still fresh.', 'evening'),
  g('A calm evening session is worth more than a frantic all-nighter.', 'evening'),
  g('Close the day with a win, however small.', 'evening'),
  // late night
  g('It’s late. Sleep is when memory sets, so keep this one short.', 'late'),
  g('A tired brain learns slowly. A short review, then bed.', 'late'),
  g('Rest is part of the study plan.', 'late'),
  g('Your exam will reward the rested version of you.', 'late'),
  g('Five questions, then lights out. Deal?', 'late'),
  g('Midnight effort is real, but so is tomorrow. Be gentle with yourself.', 'late'),
  g('If your eyes are heavy, the questions will wait for you.', 'late'),
  g('Good doctors look after themselves too. Time to sleep soon.', 'late'),
  g('Matulog na ta, Doc. Ugma napud.', 'late'),
  g('Pahulay sa usa ka higayon. Dili ka makina.', 'late'),
  // comeback
  g('Welcome back. The best time to restart is now.', 'comeback', 'general'),
  g('Missed a few days? No guilt. Just one session to get rolling again.', 'comeback', 'general'),
  g('Every comeback starts with one question.', 'comeback', 'general'),
  // Bisaya
  g('Hinay-hinay lang, pero padayon.'),
  g('Kaya nimo ni, Doc!'),
  g('Usa ka pangutana matag higayon.'),
  g('Gamay nga lakang, dakong kausaban.'),
  g('Padayon lang, ugma mas maayo pa.'),
  g('Salig lang sa imong kaugalingon.'),
  g('Ang imong umaabot nga mga pasyente nagsalig nimo.'),
  g('Sige lang, bisan hinay basta padayon.'),
  g('Ang kakapoy karon, kalipay sa board exam.'),
  g('Ayaw kalimti mokaon ug matulog.', 'evening', 'late'),
  // public domain
  pd('The good physician treats the disease; the great physician treats the patient who has the disease.', 'William Osler'),
  pd('Listen to your patient; he is telling you the diagnosis.', 'William Osler'),
  pd('Medicine is a science of uncertainty and an art of probability.', 'William Osler'),
  pd('He who studies medicine without books sails an uncharted sea, but he who studies medicine without patients does not go to sea at all.', 'William Osler'),
  pd('The best preparation for tomorrow is to do today’s work superbly well.', 'William Osler', 'general', 'morning'),
  pd('Live neither in the past nor in the future, but let each day’s work absorb your entire energies.', 'William Osler'),
  pd('Wherever the art of medicine is loved, there is also a love of humanity.', 'Hippocrates'),
  pd('Life is short, the art long.', 'Hippocrates'),
  pd('I attribute my success to this: I never gave or took any excuse.', 'Florence Nightingale'),
  pd('While we are postponing, life speeds by.', 'Seneca'),
  pd('Waste no more time arguing what a good man should be. Be one.', 'Marcus Aurelius'),
  pd('Well begun is half done.', 'Aristotle', 'general', 'morning'),
]

/** Quote for this moment: random but stable within a date + time slot; offset gives "another one". */
export function pickQuote(d: Date, offset = 0): Quote {
  const slot = slotOf(d)
  const pool = slot === 'late'
    ? QUOTES.filter((q) => q.tags.includes('late'))
    : QUOTES.filter((q) => q.tags.includes('general') || q.tags.includes(slot))
  const base = seedIndex(`${localDate(d)}|${slot}|quote`, pool.length)
  return pool[(base + offset) % pool.length]
}

export function comebackQuote(d: Date): Quote {
  const pool = QUOTES.filter((q) => q.tags.includes('comeback'))
  return pool[seedIndex(`${localDate(d)}|comeback`, pool.length)]
}
