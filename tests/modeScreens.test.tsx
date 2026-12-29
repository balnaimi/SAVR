// @vitest-environment jsdom
import { cleanup, render, screen } from '@testing-library/react'
import { I18nextProvider } from 'react-i18next'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { BackupSet, Snapshot } from '../src/shared/types'
import { DEFAULT_RETENTION, DEFAULT_RULES, DEFAULT_SCHEDULE } from '../src/shared/types'
import RestorePage from '../src/renderer/src/components/RestorePage'
import SnapshotsPage from '../src/renderer/src/components/SnapshotsPage'
import i18n from '../src/renderer/src/i18n'

const snapshot: Snapshot = {
  id: 'a'.repeat(64),
  shortId: 'aaaaaaaa',
  time: '2026-12-23T20:19:00.000Z',
  hostname: 'demo',
  paths: ['/data'],
  tags: ['set:set-1'],
  filesNew: 1,
  filesChanged: 0,
  filesUnmodified: 0,
  totalFilesProcessed: 1,
  totalBytesProcessed: 1024,
  dataAdded: 1024,
  dataAddedPacked: 512
}

const set: BackupSet = {
  id: 'set-1',
  name: 'Field archive',
  repoId: 'repo-1',
  roots: ['/data'],
  rules: DEFAULT_RULES,
  tags: [],
  groupBy: '',
  compression: '',
  retention: DEFAULT_RETENTION,
  schedule: DEFAULT_SCHEDULE,
  createdAt: '2026-12-23T20:19:00.000Z',
  lastRunAt: null,
  lastSnapshotId: null
}

const listSnapshots = vi.fn()
const listSnapshotNodes = vi.fn()

beforeEach(() => {
  listSnapshots.mockResolvedValue({ ok: true, data: [snapshot] })
  listSnapshotNodes.mockResolvedValue({ ok: true, data: [] })
  Object.defineProperty(window, 'api', {
    value: { listSnapshots, listSnapshotNodes },
    configurable: true
  })
})

afterEach(async () => {
  cleanup()
  await i18n.changeLanguage('en')
})

function snapshotsView(interfaceMode: 'simple' | 'advanced') {
  const onBrowse = vi.fn()
  render(
    <I18nextProvider i18n={i18n}>
      <SnapshotsPage
        sets={[set]}
        language="en"
        notify={vi.fn()}
        onBrowse={onBrowse}
        onRestore={vi.fn()}
        interfaceMode={interfaceMode}
        refreshToken={0}
        progress={null}
        onCancel={vi.fn()}
      />
    </I18nextProvider>
  )
  return { onBrowse }
}

async function restoreView(interfaceMode: 'simple' | 'advanced') {
  render(
    <I18nextProvider i18n={i18n}>
      <RestorePage
        language="en"
        notify={vi.fn()}
        preselected={null}
        interfaceMode={interfaceMode}
        progress={null}
        onCancel={vi.fn()}
        refreshToken={0}
      />
    </I18nextProvider>
  )
  await screen.findByText('This snapshot is empty.')
}

describe('Simple mode gating on core screens', () => {
  it('only offers Restore for a snapshot in Simple mode', async () => {
    snapshotsView('simple')
    await screen.findByRole('button', { name: 'Restore' })
    expect(screen.queryByRole('button', { name: 'Browse' })).toBeNull()
    expect(screen.queryByTitle('Forget')).toBeNull()
    expect(screen.queryByTitle('Apply retention')).toBeNull()
    expect(screen.getByRole('button', { name: 'Restore' })).toBeTruthy()
  })

  it('restores Browse and snapshot management in Advanced mode', async () => {
    snapshotsView('advanced')
    await screen.findByRole('button', { name: 'Browse' })
    expect(screen.getByRole('button', { name: 'Browse' })).toBeTruthy()
    expect(screen.getByTitle('Forget')).toBeTruthy()
    expect(screen.getByTitle('Apply retention')).toBeTruthy()
  })

  it('hides the advanced restore behavior controls in Simple mode', async () => {
    await restoreView('simple')
    expect(screen.queryByText('Dry run (do not write anything)')).toBeNull()
    expect(screen.queryByLabelText('If the file exists')).toBeNull()
  })

  it('shows the advanced restore behavior controls in Advanced mode', async () => {
    await restoreView('advanced')
    expect(screen.getByText('Dry run (do not write anything)')).toBeTruthy()
    expect(screen.getByLabelText('If the file exists')).toBeTruthy()
  })
})
