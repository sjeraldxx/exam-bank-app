export const caseJson = (over: Record<string, unknown> = {}) => JSON.stringify({
  id: 'rx-pneumonia-child-1', condition: 'Pneumonia in children', system: 'Respiratory', setting: 'BHS', title: 'Fast breathing in a toddler',
  patient: { age: '2 years', sex: 'M', weightKg: 11 },
  text: 'Cough for 3 days, RR 48.',
  steps: [
    { type: 'choose', prompt: 'Classification?', options: [{ id: 'a', text: 'Pneumonia' }, { id: 'b', text: 'Cough or cold' }], answer: ['a'], why: 'Fast breathing.', whyNot: { b: 'RR is fast.' } },
    { type: 'dose', prompt: 'Amoxicillin dose?', drug: 'amoxicillin', min: 450, max: 500, unit: 'mg', frequency: ['BID'], days: [5, 5], why: '40-45 mg/kg BID.' },
    { type: 'choose', twist: 'He comes back on day 3 with chest indrawing.', prompt: 'Next?', options: [{ id: 'a', text: 'Refer' }, { id: 'b', text: 'Continue' }], answer: ['a'], why: 'Severe pneumonia.', drugs: ['amoxicillin'] },
  ],
  lines: [{ line: 'First line', text: 'Oral amoxicillin' }],
  drugs: ['amoxicillin'], sources: ['IMCI 2019'], verified: false, ...over,
})
export const drugJson = (over: Record<string, unknown> = {}) => JSON.stringify({
  id: 'amoxicillin', name: 'Amoxicillin', class: 'Aminopenicillin', moa: 'Binds PBPs.', indications: ['Pneumonia'], contraindications: ['Penicillin allergy'],
  sideEffects: ['Rash'], pregnancy: 'Safe', forms: ['250 mg/5 mL suspension'], sources: ['PNF'], ...over,
})

