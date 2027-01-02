/** Pasted chat replies often wrap the CSV in ``` fences and add a sentence before and after. Keep only the CSV. */
export function cleanPasted(text: string): string {
  let t = text.replace(/^\uFEFF/, '')
  const fence = t.match(/```[a-z]*\s*\n([\s\S]*?)```/i)
  if (fence) t = fence[1]
  const lines = t.split(/\r?\n/)
  const start = lines.findIndex((l) => /^id,subject\b/i.test(l.trim()))
  if (start > 0) t = lines.slice(start).join('\n')
  return t.trim() + '\n'
}
