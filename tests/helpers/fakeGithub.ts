// In-memory stand-in for the GitHub contents API (only what the app uses).
export function fakeGithub(initial: Record<string, string> = {}) {
  const files = new Map(Object.entries(initial).map(([p, t]) => [p, { text: t, sha: 'sha0-' + p }]))
  let shaN = 1
  const calls: { method: string; path: string }[] = []
  const failures: { method?: string; path?: string; status?: number; network?: boolean; times: number }[] = []
  const b64 = (s: string) => Buffer.from(s, 'utf-8').toString('base64')
  const json = (status: number, body: unknown) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } })
  const fetchImpl = async (input: string | URL | Request, init: RequestInit = {}) => {
    const url = new URL(String(input))
    const method = init.method ?? 'GET'
    const path = decodeURIComponent(url.pathname.replace(/^\/repos\/[^/]+\/[^/]+\/contents\/?/, ''))
    calls.push({ method, path })
    const f = failures.find((x) => x.times > 0 && (!x.method || x.method === method) && (!x.path || x.path === path))
    if (f) {
      f.times--
      if (f.network) throw new TypeError('Failed to fetch')
      return json(f.status!, { message: 'fail' })
    }
    if (method === 'GET') {
      const file = files.get(path)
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
  return { files, calls, failures, fetch: fetchImpl as typeof fetch }
}
