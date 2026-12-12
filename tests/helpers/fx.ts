import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
export const fx = (name: string) => readFileSync(resolve(process.cwd(), 'tests/fixtures', name), 'utf-8')
