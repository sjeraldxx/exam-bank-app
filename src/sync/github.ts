export type SyncErrorKind = 'auth' | 'network' | 'conflict' | 'rate' | 'unknown'
export class SyncError extends Error {
  constructor(public kind: SyncErrorKind, message: string) {
    super(message)
    this.name = 'SyncError'
  }
}

export const RATE_MESSAGE = "GitHub's hourly limit is reached. Your answers are saved on this device and will sync automatically later."
const isRateLimited = (res: Response) => res.status === 429 || (res.status === 403 && res.headers.get('x-ratelimit-remaining') === '0')

const toB64 = (text: string) => {
  const bytes = new TextEncoder().encode(text)
  let bin = ''
  for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000))
  return btoa(bin)
}
const fromB64 = (b64: string) => {
  const bin = atob(b64.replace(/\s/g, ''))
  return new TextDecoder().decode(Uint8Array.from(bin, (c) => c.charCodeAt(0)))
}

const bytesToB64 = (bytes: Uint8Array) => {
  let bin = ''
  for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000))
  return btoa(bin)
}

export interface TreeEntry { path: string; sha: string; size: number }
/** One file change in a commit: new content, an existing blob at a new path, or a deletion (sha null). */
export type Change =
  | { path: string; content: Uint8Array | string }
  | { path: string; sha: string }
  | { path: string; sha: null }

/** GitHub refuses files over 100 MB. */
export const MAX_FILE_BYTES = 100 * 1024 * 1024

export class GitHub {
  private branch: string | null = null

  constructor(
    private token: string,
    private owner: string,
    private repo: string,
    private fetchImpl: typeof fetch = (...a) => fetch(...a),
  ) {}

  private url(path: string) {
    const p = path.split('/').map(encodeURIComponent).join('/')
    return `https://api.github.com/repos/${this.owner}/${this.repo}/contents/${p}`
  }

  private async call(path: string, init: RequestInit = {}, accept = 'application/vnd.github+json'): Promise<Response> {
    let res: Response
    try {
      res = await this.fetchImpl(this.url(path), {
        ...init,
        cache: 'no-store',
        headers: { Accept: accept, Authorization: `Bearer ${this.token}`, 'X-GitHub-Api-Version': '2022-11-28', ...(init.headers ?? {}) },
      })
    } catch (e) {
      throw new SyncError('network', 'Could not reach GitHub — you may be offline.')
    }
    if (isRateLimited(res)) throw new SyncError('rate', RATE_MESSAGE)
    if (res.status === 401 || res.status === 403) throw new SyncError('auth', 'GitHub refused the token — check it in Settings.')
    return res
  }

  private async api(url: string): Promise<Response> {
    let res: Response
    try {
      res = await this.fetchImpl(url, {
        cache: 'no-store',
        headers: { Accept: 'application/vnd.github+json', Authorization: `Bearer ${this.token}`, 'X-GitHub-Api-Version': '2022-11-28' },
      })
    } catch {
      throw new SyncError('network', 'Could not reach GitHub — you may be offline.')
    }
    if (isRateLimited(res)) throw new SyncError('rate', RATE_MESSAGE)
    return res
  }

  /** Every file in the repo with its sha and size, in one request. */
  async treeEntries(): Promise<TreeEntry[]> {
    const res = await this.api(`https://api.github.com/repos/${this.owner}/${this.repo}/git/trees/HEAD?recursive=1`)
    if (res.status === 404 || res.status === 409) return [] // empty repository
    if (res.status === 401 || res.status === 403) throw new SyncError('auth', 'GitHub refused the token — check it in Settings.')
    if (!res.ok) throw new SyncError('unknown', `GitHub error ${res.status} reading the file list`)
    const body = await res.json()
    return (body.tree ?? []).filter((t: any) => t.type === 'blob').map((t: any) => ({ path: t.path as string, sha: t.sha as string, size: Number(t.size ?? 0) }))
  }

  /** Every file in the repo with its sha, in one request. */
  async tree(): Promise<Map<string, string>> {
    return new Map((await this.treeEntries()).map((t) => [t.path, t.sha]))
  }

  private async send(method: string, path: string, body?: unknown, accept = 'application/vnd.github+json'): Promise<Response> {
    let res: Response
    try {
      res = await this.fetchImpl(`https://api.github.com/repos/${this.owner}/${this.repo}${path}`, {
        method,
        cache: 'no-store',
        headers: { Accept: accept, Authorization: `Bearer ${this.token}`, 'X-GitHub-Api-Version': '2022-11-28', ...(body ? { 'Content-Type': 'application/json' } : {}) },
        ...(body ? { body: JSON.stringify(body) } : {}),
      })
    } catch {
      throw new SyncError('network', 'Could not reach GitHub — you may be offline.')
    }
    if (isRateLimited(res)) throw new SyncError('rate', RATE_MESSAGE)
    if (res.status === 401 || res.status === 403) throw new SyncError('auth', 'GitHub refused the token — check it in Settings.')
    return res
  }

  private async ok(res: Response, what: string) {
    if (!res.ok) throw new SyncError(res.status === 409 || res.status === 422 ? 'conflict' : 'unknown', `GitHub error ${res.status} ${what}`)
    return res.json()
  }

  /** The raw bytes of a file, by its content sha (works up to GitHub's 100 MB limit). */
  async getBlob(sha: string): Promise<Blob> {
    const res = await this.send('GET', `/git/blobs/${sha}`, undefined, 'application/vnd.github.raw+json')
    if (!res.ok) throw new SyncError('unknown', `GitHub error ${res.status} downloading a file`)
    return res.blob()
  }

  /**
   * Applies several file changes as one commit on the default branch, using the Git data API, so a
   * rename or move reuses the stored file instead of uploading it again. Retries once if another device
   * committed in between. Returns the blob sha of each path that now has content.
   */
  async commitChanges(message: string, changes: Change[]): Promise<Map<string, string>> {
    if (!this.branch) this.branch = (await this.ok(await this.send('GET', ''), 'reading the repository')).default_branch ?? 'main'
    const shas = new Map<string, string>()
    const entries: { path: string; mode: '100644'; type: 'blob'; sha: string | null }[] = []
    for (const c of changes) {
      let sha: string | null
      if ('content' in c) {
        const bytes = typeof c.content === 'string' ? new TextEncoder().encode(c.content) : c.content
        if (bytes.length > MAX_FILE_BYTES) throw new SyncError('unknown', `${c.path.split('/').pop()} is over GitHub's 100 MB limit.`)
        sha = (await this.ok(await this.send('POST', '/git/blobs', { content: bytesToB64(bytes), encoding: 'base64' }), 'uploading a file')).sha
      } else sha = c.sha
      if (sha) shas.set(c.path, sha)
      entries.push({ path: c.path, mode: '100644', type: 'blob', sha })
    }
    for (let attempt = 0; ; attempt++) {
      const ref = await this.ok(await this.send('GET', `/git/ref/heads/${this.branch}`), 'reading the branch')
      const head = ref.object.sha
      const base = (await this.ok(await this.send('GET', `/git/commits/${head}`), 'reading the last commit')).tree.sha
      const tree = (await this.ok(await this.send('POST', '/git/trees', { base_tree: base, tree: entries }), 'building the commit')).sha
      const commit = (await this.ok(await this.send('POST', '/git/commits', { message, tree, parents: [head] }), 'saving the commit')).sha
      const res = await this.send('PATCH', `/git/refs/heads/${this.branch}`, { sha: commit })
      if (res.ok) return shas
      if ((res.status === 409 || res.status === 422) && attempt === 0) continue // another device moved the branch: rebuild on top
      await this.ok(res, 'updating the branch')
    }
  }

  /** A private repo the token can't see also answers 404, so check the repo itself before trusting an empty listing. */
  async checkRepo(): Promise<void> {
    const res = await this.api(`https://api.github.com/repos/${this.owner}/${this.repo}`)
    if (res.status === 401 || res.status === 403 || res.status === 404) {
      throw new SyncError('auth', `Can't open ${this.owner}/${this.repo} — check the repository name in Settings and that your token has access to it.`)
    }
    if (!res.ok) throw new SyncError('unknown', `GitHub error ${res.status}`)
  }

  async list(path: string): Promise<{ path: string; sha: string; type: 'file' | 'dir' }[]> {
    const res = await this.call(path)
    if (res.status === 404) return []
    if (!res.ok) throw new SyncError('unknown', `GitHub error ${res.status} listing ${path}`)
    const body = await res.json()
    return Array.isArray(body) ? body.map((x: any) => ({ path: x.path, sha: x.sha, type: x.type === 'dir' ? 'dir' : 'file' })) : []
  }

  /** Every file under a folder, recursively. */
  async listTree(prefix: string): Promise<{ path: string; sha: string; type: 'file' | 'dir' }[]> {
    const out: { path: string; sha: string; type: 'file' | 'dir' }[] = []
    for (const entry of await this.list(prefix)) {
      if (entry.type === 'dir') out.push(...(await this.listTree(entry.path)))
      else out.push(entry)
    }
    return out
  }

  /** Raw bytes of a file (images). */
  async getRaw(path: string): Promise<Blob> {
    const res = await this.call(path, {}, 'application/vnd.github.raw+json')
    if (!res.ok) throw new SyncError('unknown', `GitHub error ${res.status} reading ${path}`)
    return res.blob()
  }

  async get(path: string): Promise<{ text: string; sha: string } | null> {
    const res = await this.call(path)
    if (res.status === 404) return null
    if (!res.ok) throw new SyncError('unknown', `GitHub error ${res.status} reading ${path}`)
    const body = await res.json()
    if (body.content || !body.size) return { text: body.content ? fromB64(body.content) : '', sha: body.sha }
    // Files over 1 MB come without inline content: fetch the raw bytes.
    const raw = await this.call(path, {}, 'application/vnd.github.raw+json')
    if (!raw.ok) throw new SyncError('unknown', `GitHub error ${raw.status} reading ${path}`)
    return { text: await raw.text(), sha: body.sha }
  }

  async put(path: string, text: string, message: string, sha?: string): Promise<string> {
    const res = await this.call(path, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ message, content: toB64(text), ...(sha ? { sha } : {}) }),
    })
    if (res.status === 409 || res.status === 422) throw new SyncError('conflict', `Someone else changed ${path} at the same time.`)
    if (!res.ok) throw new SyncError('unknown', `GitHub error ${res.status} writing ${path}`)
    return (await res.json()).content.sha
  }
}
