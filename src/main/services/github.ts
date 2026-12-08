/** Minimal, safe GitHub integration. Tokens never leave the main process. */

import { app, safeStorage, shell } from 'electron'
import { existsSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { execFile } from 'node:child_process'
import { promisify } from 'node:util'
import type {
  GitHubRepository,
  GitHubStatus,
  GitChange,
  GitCommitSummary,
  SourceControlStatus
} from '../../shared/api'

const execFileAsync = promisify(execFile)
const GITHUB_API = 'https://api.github.com'
const TOKEN_FILE = 'github-token.bin'

function tokenPath(): string {
  return join(app.getPath('userData'), TOKEN_FILE)
}

function readToken(): string | null {
  try {
    if (!existsSync(tokenPath())) return null
    const stored = readFileSync(tokenPath(), 'utf8')
    if (stored.startsWith('enc:')) {
      if (!safeStorage.isEncryptionAvailable()) return null
      return safeStorage.decryptString(Buffer.from(stored.slice(4), 'base64'))
    }
    if (stored.startsWith('raw:')) return Buffer.from(stored.slice(4), 'base64').toString('utf8')
    return null
  } catch {
    return null
  }
}

function saveToken(token: string): void {
  const stored = safeStorage.isEncryptionAvailable()
    ? `enc:${safeStorage.encryptString(token).toString('base64')}`
    : `raw:${Buffer.from(token, 'utf8').toString('base64')}`
  writeFileSync(tokenPath(), stored, { encoding: 'utf8', mode: 0o600 })
}

function clearToken(): void {
  try {
    rmSync(tokenPath(), { force: true })
  } catch {
    // Ignore.
  }
}

async function api<T>(path: string, token: string, init?: RequestInit): Promise<T> {
  const response = await fetch(`${GITHUB_API}${path}`, {
    ...init,
    headers: {
      Accept: 'application/vnd.github+json',
      Authorization: `Bearer ${token}`,
      'X-GitHub-Api-Version': '2022-11-28',
      'User-Agent': 'vbacode',
      ...(init?.headers ?? {})
    }
  })
  if (!response.ok) {
    let message = `GitHub respondeu ${response.status}.`
    try {
      const body = (await response.json()) as { message?: string }
      if (body.message) message = body.message
    } catch {
      // Keep status message.
    }
    throw new Error(message)
  }
  return (await response.json()) as T
}

async function currentUser(token: string): Promise<GitHubStatus['user']> {
  const user = await api<{
    login: string
    name: string | null
    avatar_url: string
    html_url: string
  }>('/user', token)
  return {
    login: user.login,
    name: user.name,
    avatarUrl: user.avatar_url,
    htmlUrl: user.html_url
  }
}

export async function githubStatus(): Promise<GitHubStatus> {
  const token = readToken()
  if (!token) return { connected: false, user: null }
  try {
    return { connected: true, user: await currentUser(token) }
  } catch {
    return { connected: false, user: null }
  }
}

export async function setGitHubToken(token: string): Promise<GitHubStatus> {
  const trimmed = token.trim()
  if (trimmed.length < 20 || trimmed.length > 255) throw new Error('Token GitHub inválido.')
  const user = await currentUser(trimmed)
  saveToken(trimmed)
  return { connected: true, user }
}

export function clearGitHubToken(): void {
  clearToken()
}

export async function listRepositories(): Promise<GitHubRepository[]> {
  const token = readToken()
  if (!token) throw new Error('GitHub não está ligado.')
  const repos = await api<
    Array<{
      full_name: string
      name: string
      owner: { login: string }
      private: boolean
      default_branch: string
      html_url: string
      updated_at: string
    }>
  >(
    '/user/repos?sort=updated&per_page=40&affiliation=owner,collaborator,organization_member',
    token
  )
  return repos.map((repo) => ({
    fullName: repo.full_name,
    name: repo.name,
    owner: repo.owner.login,
    private: repo.private,
    defaultBranch: repo.default_branch,
    htmlUrl: repo.html_url,
    updatedAt: repo.updated_at
  }))
}

async function git(
  args: string[],
  cwd: string,
  timeout = 15000
): Promise<{ stdout: string; stderr: string }> {
  try {
    const result = await execFileAsync('git', args, {
      cwd,
      timeout,
      maxBuffer: 1024 * 1024,
      windowsHide: true
    })
    return { stdout: result.stdout, stderr: result.stderr }
  } catch (error) {
    const typed = error as { stdout?: string; stderr?: string; message?: string }
    const detail = (typed.stderr || typed.stdout || typed.message || '').trim()
    throw new Error(detail || 'O comando git falhou.')
  }
}

function workdir(path: string): string {
  try {
    const info = statSync(path)
    return info.isDirectory() ? path : dirname(path)
  } catch {
    return path
  }
}

export async function sourceControlStatus(path: string): Promise<SourceControlStatus> {
  const empty: SourceControlStatus = {
    gitAvailable: false,
    isRepo: false,
    root: null,
    branch: null,
    ahead: 0,
    behind: 0,
    remoteUrl: null,
    changes: [],
    commits: []
  }
  if (!path) return { ...empty, error: 'Nenhum projecto aberto.' }
  const cwd = workdir(path)
  try {
    const version = await git(['--version'], cwd, 5000)
    if (!version.stdout.toLowerCase().includes('git version')) return empty
  } catch {
    return { ...empty, error: 'Git não está instalado ou não está no PATH.' }
  }
  try {
    const top = await git(['rev-parse', '--show-toplevel'], cwd, 5000)
    const root = top.stdout.trim()
    const branchResult = await git(['rev-parse', '--abbrev-ref', 'HEAD'], root, 5000).catch(() => ({
      stdout: ''
    }))
    const branch = branchResult.stdout.trim() || null
    const remoteResult = await git(['remote', 'get-url', 'origin'], root, 5000).catch(() => ({
      stdout: ''
    }))
    const remoteUrl = remoteResult.stdout.trim() || null
    const statusResult = await git(['status', '--porcelain=v1'], root, 10000).catch(() => ({
      stdout: ''
    }))
    const changes: GitChange[] = statusResult.stdout
      .split(/\r?\n/)
      .filter(Boolean)
      .map((line) => {
        const status = line.slice(0, 2).trim() || line.slice(0, 2)
        const file = line.slice(3)
        const renamed = file.includes(' -> ') ? (file.split(' -> ').pop() ?? file) : file
        return { path: renamed, status }
      })
    let ahead = 0
    let behind = 0
    if (branch) {
      const count = await git(
        ['rev-list', '--left-right', '--count', `${branch}...@{u}`],
        root,
        5000
      ).catch(() => ({ stdout: '0\t0' }))
      const parts = count.stdout.trim().split(/\s+/)
      if (parts.length === 2) {
        behind = Number.parseInt(parts[0], 10) || 0
        ahead = Number.parseInt(parts[1], 10) || 0
      }
    }
    const log = await git(['log', '-6', '--pretty=format:%h%x09%s%x09%cr'], root, 5000).catch(
      () => ({ stdout: '' })
    )
    const commits: GitCommitSummary[] = log.stdout
      .split(/\r?\n/)
      .filter(Boolean)
      .map((line) => {
        const [hash, subject, relativeDate] = line.split('\t')
        return { hash, subject, relativeDate }
      })
    return {
      gitAvailable: true,
      isRepo: true,
      root,
      branch,
      ahead,
      behind,
      remoteUrl,
      changes,
      commits
    }
  } catch {
    return {
      gitAvailable: true,
      isRepo: false,
      root: null,
      branch: null,
      ahead: 0,
      behind: 0,
      remoteUrl: null,
      changes: [],
      commits: [],
      error: 'Esta pasta não é um repositório Git.'
    }
  }
}

export async function commitProject(path: string, message: string): Promise<void> {
  const trimmed = message.trim()
  if (trimmed.length === 0 || trimmed.length > 200) throw new Error('Mensagem de commit inválida.')
  const status = await sourceControlStatus(path)
  if (!status.isRepo || !status.root)
    throw new Error(status.error || 'Repositório Git não encontrado.')
  if (status.changes.length === 0) throw new Error('Não há alterações para commit.')
  await git(['add', '-A'], status.root, 15000)
  await git(['commit', '-m', trimmed], status.root, 30000)
}

function githubRemote(url: string): { owner: string; repo: string } | null {
  const https = /^https:\/\/github\.com\/([^/]+)\/([^/]+?)(?:\.git)?\/?$/.exec(url.trim())
  const ssh = /^git@github\.com:([^/]+)\/([^/]+?)(?:\.git)?$/.exec(url.trim())
  const sshUrl = /^ssh:\/\/git@github\.com\/([^/]+)\/([^/]+?)(?:\.git)?$/.exec(url.trim())
  const match = https || ssh || sshUrl
  return match ? { owner: match[1], repo: match[2] } : null
}

function sanitize(text: string, token: string): string {
  return text
    .split(token)
    .join('***')
    .replace(/https:\/\/[^@\s]+@github\.com/g, 'https://github.com')
}

export async function pushProject(path: string): Promise<string> {
  const token = readToken()
  if (!token) throw new Error('GitHub não está ligado.')
  const status = await sourceControlStatus(path)
  if (!status.isRepo || !status.root)
    throw new Error(status.error || 'Repositório Git não encontrado.')
  if (!status.remoteUrl) throw new Error('O repositório não tem remoto "origin".')
  const repo = githubRemote(status.remoteUrl)
  if (!repo) throw new Error('O remoto "origin" não aponta para GitHub.')
  if (!status.branch || status.branch === 'HEAD')
    throw new Error('A branch atual não está definida.')
  const authUrl = `https://x-access-token:${encodeURIComponent(token)}@github.com/${repo.owner}/${repo.repo}.git`
  try {
    const result = await git(
      ['push', authUrl, `HEAD:refs/heads/${status.branch}`],
      status.root,
      60000
    )
    return sanitize((result.stderr || result.stdout).trim(), token) || 'Push concluído.'
  } catch (error) {
    throw new Error(sanitize((error as Error).message, token))
  }
}

export async function openGitHubUrl(url: string): Promise<void> {
  if (!/^https:\/\/github\.com\//.test(url)) throw new Error('URL GitHub inválida.')
  await shell.openExternal(url)
}
