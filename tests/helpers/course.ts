/** A small valid lesson and diagram used across course tests. */
export const SVG = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 200 100">
  <g data-group="1"><rect data-part="skin" x="0" y="0" width="200" height="10" fill="none" stroke="var(--ink)"/><text data-label="skin" x="5" y="8">Skin</text></g>
  <g data-group="2"><rect data-part="eo" x="0" y="20" width="200" height="10" fill="none" stroke="var(--ink)"/><text data-label="eo" x="5" y="28">External oblique</text></g>
  <g data-group="3"><rect data-part="io" x="0" y="40" width="200" height="10" fill="none" stroke="var(--ink)"/><text data-label="io" x="5" y="48">Internal oblique</text></g>
</svg>`

export function lessonJson(over: Record<string, unknown> = {}) {
  return {
    id: 'wall-layers', unit: 'Anterior abdominal wall and inguinal region', unitOrder: 1, order: 1,
    title: 'Layers of the anterior abdominal wall', kind: 'anatomy', minutes: 12,
    goal: 'Name the layers from skin to peritoneum.', leaveOut: 'Rectus sheath variations below the arcuate line.',
    diagrams: [{ id: 'wall', title: 'Layers', parts: [
      { id: 'skin', name: 'Skin', aliases: [] },
      { id: 'eo', name: 'External oblique', aliases: ['external oblique muscle'] },
      { id: 'io', name: 'Internal oblique', aliases: ['internal oblique muscle'] },
    ] }],
    steps: [
      { type: 'diagram', diagram: 'wall', caption: 'From outside in.' },
      { type: 'build', diagram: 'wall', groups: [{ parts: ['skin'], note: 'Skin first.' }, { parts: ['eo'], note: 'Then external oblique.' }, { parts: ['io'], note: 'Then internal oblique.' }] },
      { type: 'table', columns: ['Muscle', 'Fibers run'], rows: [{ cells: ['External oblique', 'Down and medially'], test: [1] }, { cells: ['Internal oblique', 'Up and medially'], test: [1] }] },
      { type: 'mnemonic', mnemonic: 'Hands in pockets', expansion: ['External oblique fibers run like fingers in front pockets'] },
      { type: 'surgeon', text: 'A gridiron incision splits, not cuts, the muscles.' },
      { type: 'note', text: 'Three flat muscles, then transversalis fascia.' },
    ],
    items: [
      { id: 'i1', type: 'label', diagram: 'wall', part: 'eo' },
      { id: 'i2', type: 'blank', text: 'The ___ fibers run down and medially.', answer: 'External oblique', aliases: ['external oblique muscle'] },
      { id: 'i3', type: 'order', prompt: 'Outside to inside', sequence: ['Skin', 'External oblique', 'Internal oblique'] },
      { id: 'i4', type: 'cell', step: 2, row: 1, col: 1 },
    ],
    sources: ['Moore, Clinically Oriented Anatomy, 8th ed., ch. 5'],
    verified: true,
    ...over,
  }
}
