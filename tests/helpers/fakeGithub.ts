// In-memory stand-in for the GitHub contents API (only what the app uses).
import { createHash } from 'node:crypto'
const gitSha = (b: Buffer) => createHash('sha1').update(Buffer.concat([Buffer.from(`blob ${b.length}\0`), b])).digest('hex')
export function fakeGithub(initial: Record<string, string> = {}) {
  const files = new Map<string, { text: string; sha: string; bytes?: Buffer }>(Object.entries(initial).map(([p, t]) => [p, { text: t, sha: gitSha(Buffer.from(t, 'utf-8')) }]))
  let shaN = 1
  const calls: { method: string; path: string }[] = []
  const failures: { method?: string; path?: string; status?: number; network?: boolean; times: number; before?: () => void; headers?: Record<string, string> }[] = []
  const state = { repoMissing: false, head: 'c0', commits: 0, refConflicts: 0 }
  const blobs = new Map<string, Buffer>()
  const bytesOf = (f: { text: string; bytes?: Buffer }) => f.bytes ?? Buffer.from(f.text, 'utf-8')
  const pendingTrees = new Map<string, { path: string; sha: string | null }[]>()
  const pendingCommits = new Map<string, string>()
  const b64 = (s: string) => Buffer.from(s, 'utf-8').toString('base64')
  const json = (status: number, body: unknown) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } })
  const fetchImpl = async (input: string | URL | Request, init: RequestInit = {}) => {
    const url = new URL(String(input))
    const method = init.method ?? 'GET'
    if (/^\/repos\/[^/]+\/[^/]+\/git\/trees\//.test(url.pathname)) {
      calls.push({ method, path: '<tree>' })
      const f = failures.find((x) => x.times > 0 && !x.method && !x.path)
      if (f) { f.times--; if (f.network) throw new TypeError('Failed to fetch'); return new Response(JSON.stringify({ message: 'fail' }), { status: f.status!, headers: f.headers }) }
      if (state.repoMissing) return json(404, { message: 'Not Found' })
      return json(200, { truncated: false, tree: [...files].map(([p, f]) => ({ path: p, type: 'blob', sha: f.sha, size: bytesOf(f).length })) })
    }
    if (/^\/repos\/[^/]+\/[^/]+$/.test(url.pathname)) {
      calls.push({ method, path: '<repo>' })
      return state.repoMissing ? json(404, { message: 'Not Found' }) : json(200, { full_name: url.pathname.slice(7), private: true, default_branch: 'main' })
    }
    const git = /^\/repos\/[^/]+\/[^/]+\/git\/(.+)$/.exec(url.pathname)
    if (git) {
      const rest = git[1]
      calls.push({ method, path: `<git ${method} ${rest.split('/')[0]}>` })
      const body = init.body ? JSON.parse(String(init.body)) : null
      if (method === 'GET' && rest.startsWith('blobs/')) {
        const sha = rest.slice(6)
        const hit = blobs.get(sha) ?? [...files.values()].map((f) => (f.sha === sha ? bytesOf(f) : null)).find(Boolean)
        return hit ? new Response(new Uint8Array(hit), { status: 200 }) : json(404, {})
      }
      if (method === 'POST' && rest === 'blobs') {
        const bytes = Buffer.from(body.content, 'base64')
        const sha = gitSha(bytes)
        blobs.set(sha, bytes)
        return json(201, { sha })
      }
      if (method === 'GET' && rest.startsWith('ref/heads/')) return json(200, { object: { sha: state.head } })
      if (method === 'GET' && rest.startsWith('commits/')) return json(200, { tree: { sha: `tree-of-${rest.slice(8)}` } })
      if (method === 'POST' && rest === 'trees') {
        const t = `tree${shaN++}`
        pendingTrees.set(t, body.tree)
        return json(201, { sha: t })
      }
      if (method === 'POST' && rest === 'commits') {
        const c = `commit${shaN++}`
        pendingCommits.set(c, body.tree)
        return json(201, { sha: c })
      }
      if (method === 'PATCH' && rest.startsWith('refs/heads/')) {
        if (state.refConflicts > 0) { state.refConflicts--; state.head = `moved${shaN++}`; return json(422, { message: 'Update is not a fast forward' }) }
        const entries = pendingTrees.get(pendingCommits.get(body.sha)!)!
        for (const e of entries) {
          if (e.sha === null) { files.delete(e.path); continue }
          const bytes = blobs.get(e.sha) ?? [...files.values()].map((f) => (f.sha === e.sha ? bytesOf(f) : null)).find(Boolean)!
          files.set(e.path, { text: bytes.toString('utf-8'), bytes, sha: e.sha })
        }
        state.head = body.sha
        state.commits++
        return json(200, { object: { sha: body.sha } })
      }
      return json(405, {})
    }
    const path = decodeURIComponent(url.pathname.replace(/^\/repos\/[^/]+\/[^/]+\/contents\/?/, ''))
    calls.push({ method, path })
    const f = failures.find((x) => x.times > 0 && (!x.method || x.method === method) && (!x.path || x.path === path))
    if (f) {
      f.times--
      f.before?.()
      if (f.network) throw new TypeError('Failed to fetch')
      return new Response(JSON.stringify({ message: 'fail' }), { status: f.status!, headers: { 'content-type': 'application/json', ...(f.headers ?? {}) } })
    }
    if (method === 'GET') {
      const file = files.get(path)
      const accept = String((init.headers as Record<string, string> | undefined)?.Accept ?? '')
      if (file && accept.includes('raw')) return new Response(file.text, { status: 200 })
      if (file) return json(200, { type: 'file', path, sha: file.sha, encoding: 'base64', content: b64(file.text).replace(/(.{60})/g, '$1\n') })
      const kids = new Map<string, 'file' | 'dir'>()
      for (const p of files.keys()) if (p.startsWith(path + '/')) {
        const rest = p.slice(path.length + 1)
        const head = rest.split('/')[0]
        kids.set(path + '/' + head, rest.includes('/') ? 'dir' : 'file')
      }
      if (!kids.size) return json(404, { message: 'Not Found' })
      return json(200, [...kids].map(([p, type]) => ({ path: p, type, sha: files.get(p)?.sha ?? 'dir' })))
    }
    if (method === 'PUT') {
      const body = JSON.parse(String(init.body))
      const cur = files.get(path)
      if (cur && body.sha !== cur.sha) return json(409, { message: 'sha mismatch' })
      if (!cur && body.sha) return json(422, { message: 'no such file' })
      const sha = `sha${shaN++}`
      files.set(path, { text: Buffer.from(body.content, 'base64').toString('utf-8'), sha })
      return json(cur ? 200 : 201, { content: { path, sha } })
    }
    return json(405, {})
  }
  return { files, blobs, calls, failures, state, fetch: fetchImpl as typeof fetch }
}
