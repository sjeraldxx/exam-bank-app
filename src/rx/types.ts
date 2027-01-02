/** One answer option in a choose step. */
export interface RxOption { id: string; text: string }

interface StepBase {
  /** Shown before the step: new information that changes the patient or the situation. */
  twist?: string
  prompt: string
  /** The explanation shown after Check. */
  why: string
  /** Drug cards to link from this step's feedback. */
  drugs?: string[]
}
/** Pick one (or, with several answers, all that apply). */
export interface ChooseStep extends StepBase { type: 'choose'; options: RxOption[]; answer: string[]; whyNot?: Record<string, string> }
/** Write the dose: amount per dose in [min, max] of unit, one of the accepted frequencies, days in [days[0], days[1]] (null = no duration). */
export interface DoseStep extends StepBase { type: 'dose'; drug: string; min: number; max: number; unit: string; frequency: string[]; days: [number, number] | null }
export type RxStep = ChooseStep | DoseStep

export interface RxPatient { age: string; sex: 'M' | 'F'; weightKg?: number; flags?: string[] }

export interface RxCase {
  id: string
  condition: string
  system: string
  /** Where you are: BHS, RHU, district hospital, etc. */
  setting: string
  title: string
  patient: RxPatient
  text: string
  steps: RxStep[]
  /** First, second, third lines and so on, shown at the end. */
  lines: { line: string; text: string }[]
  drugs: string[]
  sources: string[]
  verified: boolean
  file: string
}

export interface DrugCard {
  id: string
  name: string
  class: string
  moa: string
  indications: string[]
  contraindications: string[]
  sideEffects: string[]
  boxedWarning?: string
  pregnancy: string
  lactation?: string
  renal?: string
  interactions?: string[]
  monitoring?: string
  forms: string[]
  sources: string[]
  file: string
}

export const rxKey = (caseId: string) => `rx/${caseId}`
