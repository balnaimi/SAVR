import { describe, expect, it } from 'vitest'
import { parseJsonLines, parseResticLine, type ParsedResticLine } from '../src/main/restic/runner'

function parse(line: string): ParsedResticLine {
  const result = parseResticLine(line)
  expect(result).not.toBeNull()
  return result as ParsedResticLine
}

describe('parseResticLine', () => {
  it('ignores blank lines', () => {
    expect(parseResticLine('')).toBeNull()
    expect(parseResticLine('   ')).toBeNull()
  })

  it('reports non-JSON output as an error instead of throwing', () => {
    const result = parse('unexpected plain text')
    expect(result.kind).toBe('error')
    expect(result.message).toBe('unexpected plain text')
  })

  it('parses a status record with the progress counters', () => {
    const result = parse(
      JSON.stringify({
        message_type: 'status',
        percent_done: 0.58,
        total_files: 400,
        files_done: 208,
        total_bytes: 120_000_000,
        bytes_done: 69_600_000,
        seconds_elapsed: 11,
        seconds_remaining: 8,
        current_files: ['/data/a/big30.jpg'],
        error_count: 0
      })
    )
    expect(result.kind).toBe('status')
    expect(result.progress).toEqual({
      percent: 58,
      filesDone: 208,
      totalFiles: 400,
      bytesDone: 69_600_000,
      totalBytes: 120_000_000,
      secondsElapsed: 11,
      secondsRemaining: 8,
      currentFiles: ['/data/a/big30.jpg'],
      errorCount: 0
    })
  })

  it('tolerates a status record without the optional fields', () => {
    const result = parse(JSON.stringify({ message_type: 'status' }))
    expect(result.kind).toBe('status')
    expect(result.progress).toMatchObject({
      percent: 0,
      filesDone: 0,
      totalFiles: 0,
      bytesDone: 0,
      totalBytes: 0,
      currentFiles: [],
      errorCount: 0
    })
  })

  it('parses the summary record', () => {
    const summary = {
      message_type: 'summary',
      files_new: 3,
      data_added: 1234,
      snapshot_id: 'abc123'
    }
    const result = parse(JSON.stringify(summary))
    expect(result.kind).toBe('summary')
    expect(result.summary).toEqual(summary)
    expect(result.snapshotId).toBe('abc123')
  })

  it('collects error records', () => {
    const result = parse(JSON.stringify({ message_type: 'error', message: 'pack is broken' }))
    expect(result.kind).toBe('error')
    expect(result.message).toBe('pack is broken')
  })

  it('collects exit_error records with their code', () => {
    const result = parse(
      JSON.stringify({ message_type: 'exit_error', code: 12, message: 'wrong password' })
    )
    expect(result.kind).toBe('error')
    expect(result.message).toBe('wrong password')
  })

  it('extracts a snapshot id from a snapshot record', () => {
    const result = parse(
      JSON.stringify({ message_type: 'snapshot', id: 'deadbeef', short_id: 'deadbeef' })
    )
    expect(result.kind).toBe('other')
    expect(result.snapshotId).toBe('deadbeef')
  })
})

describe('parseJsonLines', () => {
  it('parses restic ls output that has one JSON object per line', () => {
    const text = [
      '{"time":"2026-01-01T00:00:00Z","paths":["/data"]}',
      '{"name":"a.txt","type":"file","path":"/data/a.txt","size":3}',
      '{"name":"b.txt","type":"file","path":"/data/b.txt","size":4}'
    ].join('\n')
    expect(parseJsonLines(text)).toHaveLength(3)
    expect(parseJsonLines(text)[1]).toMatchObject({ name: 'a.txt', type: 'file' })
  })

  it('accepts a normal JSON array and empty output', () => {
    expect(parseJsonLines('[{"id":"a"},{"id":"b"}]')).toHaveLength(2)
    expect(parseJsonLines('  ')).toEqual([])
  })

  it('combines an array document with a following summary document', () => {
    const text = '[{"remove":[{"id":"a"}]}]\n{"message_type":"summary","remove":1}'
    const parsed = parseJsonLines(text)
    expect(parsed).toHaveLength(2)
    expect(parsed[1]).toMatchObject({ message_type: 'summary', remove: 1 })
  })
})
