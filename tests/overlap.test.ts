import { mkdir, mkdtemp, rm, symlink, writeFile } from 'fs/promises'
import { tmpdir } from 'os'
import { join } from 'path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { checkLocalOverlap, isLocalRepository, pathsOverlap } from '../src/main/backup/overlap'

describe('pathsOverlap', () => {
  it('accepts sibling and unrelated paths', () => {
    expect(pathsOverlap('/home/u/Pictures', '/mnt/disk2/savr').ok).toBe(true)
    expect(pathsOverlap('/home/u', '/home/u-backup').ok).toBe(true)
    expect(pathsOverlap('/a/b', '/a/bc').ok).toBe(true)
  })

  it('rejects a repository inside a backup root', () => {
    const result = pathsOverlap('/home/u', '/home/u/backup')
    expect(result.ok).toBe(false)
    expect(result.reason).toBe('repositoryInsideRoot')
    expect(result.root).toBe('/home/u')
  })

  it('rejects a repository nested deeper inside a root', () => {
    expect(pathsOverlap('/home/u', '/home/u/.local/share/repo').reason).toBe('repositoryInsideRoot')
  })

  it('rejects a root inside the repository', () => {
    expect(pathsOverlap('/mnt/disk/repo/photos', '/mnt/disk/repo').reason).toBe(
      'rootInsideRepository'
    )
  })

  it('rejects an identical path', () => {
    expect(pathsOverlap('/data', '/data').reason).toBe('samePath')
    expect(pathsOverlap('/data/', '/data').reason).toBe('samePath')
  })

  it('normalises relative segments', () => {
    expect(pathsOverlap('/home/u/./x/..', '/home/u/backup').reason).toBe('repositoryInsideRoot')
  })
})

describe('isLocalRepository', () => {
  it('treats schemes as remote', () => {
    expect(isLocalRepository('/mnt/disk2/savr')).toBe(true)
    expect(isLocalRepository('relative/path')).toBe(true)
    expect(isLocalRepository('sftp:user@host:/srv/repo')).toBe(false)
    expect(isLocalRepository('rest:https://host/')).toBe(false)
    expect(isLocalRepository('s3:s3.amazonaws.com/bucket')).toBe(false)
  })
})

describe('checkLocalOverlap', () => {
  let dir = ''

  beforeAll(async () => {
    dir = await mkdtemp(join(tmpdir(), 'savr-overlap-'))
    await mkdir(join(dir, 'photos'), { recursive: true })
    await mkdir(join(dir, 'repo'), { recursive: true })
  })

  afterAll(async () => {
    if (dir) await rm(dir, { recursive: true, force: true })
  })

  it('passes for a repository next to the backed up folders', async () => {
    const result = await checkLocalOverlap([join(dir, 'photos')], join(dir, 'repo'))
    expect(result.ok).toBe(true)
    expect(result.checked).toBe(true)
  })

  it('catches overlap hidden behind a symlink', async () => {
    const link = join(dir, 'linked-repo')
    try {
      await symlink(join(dir, 'repo'), link)
    } catch {
      return // symlinks unavailable in this environment
    }
    const result = await checkLocalOverlap([dir], link)
    expect(result.ok).toBe(false)
    expect(result.reason).toBe('repositoryInsideRoot')
  })

  it('skips the check for a remote repository', async () => {
    const result = await checkLocalOverlap([dir], 'sftp:user@host:/srv/repo')
    expect(result.ok).toBe(true)
    expect(result.checked).toBe(false)
  })

  it('works when the repository does not exist yet', async () => {
    const result = await checkLocalOverlap([join(dir, 'photos')], join(dir, 'not-created-yet'))
    expect(result.ok).toBe(true)
  })

  it('still catches a not-yet-created repository inside a root', async () => {
    const result = await checkLocalOverlap([dir], join(dir, 'photos', 'new-repo'))
    expect(result.ok).toBe(false)
  })

  it('ignores a regular file that happens to sit where the repository would be', async () => {
    await writeFile(join(dir, 'photos', 'file.txt'), 'x')
    const result = await checkLocalOverlap([join(dir, 'photos')], join(dir, 'photos', 'file.txt'))
    expect(result.ok).toBe(false)
  })
})
