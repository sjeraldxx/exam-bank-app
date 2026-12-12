import type { Bloom, SubjectCode } from './types'

export const SUBJECTS: Record<SubjectCode, { name: string }> = {
  BIOCHEM: { name: 'Biochemistry' },
  ANAT: { name: 'Anatomy & Histology' },
  PHYSIO: { name: 'Physiology' },
  PATH: { name: 'Pathology' },
  PHARMA: { name: 'Pharmacology & Therapeutics' },
  MICRO: { name: 'Microbiology & Parasitology' },
  LEGMED: { name: 'Legal Medicine, Jurisprudence & Ethics' },
  PEDIA: { name: 'Pediatrics & Nutrition' },
  OB: { name: 'Obstetrics & Gynecology' },
  IM: { name: 'Medicine' },
  SURG: { name: 'Surgery' },
  PCM: { name: 'Preventive Medicine & Public Health' },
}
export const SUBJECT_CODES = Object.keys(SUBJECTS) as SubjectCode[]
export const BLOOMS: Bloom[] = ['remember', 'understand', 'apply', 'analyze', 'evaluate', 'create']
export const BLOOM_LOWER: Bloom[] = ['remember', 'understand']

export const THRESHOLDS = {
  masteredShare: 0.8,
  masteredDays: 2,
  masteredAcc: 0.8,
  recentN: 20,
  weakAcc: 0.6,
  weakMinAttempts: 5,
  weakMisses: 3,
  weakWindowDays: 14,
}
export const EXAM_SECONDS_DEFAULT = 60

const pad = (n: number) => String(n).padStart(2, '0')
export function localDate(d: Date): string {
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`
}
export function parseLocalDate(s: string): Date {
  const [y, m, d] = s.split('-').map(Number)
  return new Date(y, m - 1, d)
}
export function addDays(date: string, n: number): string {
  const d = parseLocalDate(date)
  d.setDate(d.getDate() + n)
  return localDate(d)
}
export function weekStart(date: string): string {
  const dow = (parseLocalDate(date).getDay() + 6) % 7 // Monday = 0
  return addDays(date, -dow)
}
