import type { Commonness, Section, StationType, Ward } from '../domain/types'
export const WARD_LABEL: Record<Ward, string> = { IM: 'Internal Medicine', PEDIA: 'Pediatrics', OB: 'OB-Gyn', SURG: 'Surgery', FCM: 'Family & Community Medicine', PSYCH: 'Psychiatry' }
export const TYPE_LABEL: Record<StationType, string> = { history: 'History taking', pe: 'Physical exam', data: 'Data interpretation', management: 'Management', counseling: 'Counseling' }
export const COMMON_LABEL: Record<Commonness, string> = { common: 'Common', uncommon: 'Uncommon', rare: 'Rare' }
export const SECTION_LABEL: Record<Section, string> = { history: 'History', pe: 'Physical exam', data: 'Tests', assessment: 'Assessment', plan: 'Plan', counseling: 'Counseling', communication: 'Communication' }
