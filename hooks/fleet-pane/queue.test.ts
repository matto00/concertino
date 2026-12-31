import { test, expect } from 'claude-code/testing'
import { closedRows, queueView } from './queue'
import { fingerprint } from './lanes'
import type { QueueRow } from '../../types'

const ENTRY = { ticket: 'CON-1', state: 'ready', position: 1, title: 'A thing', state_why: 'because' }
const view = (over: object = {}) => ({ entries: [ENTRY], busy: 1, lanes: 2, ...over })
const ok = (over: object = {}) => {
  const got = queueView(view(over))
  if (got.kind !== 'ok') throw new Error(`read ${got.kind}`)
  return got
}

test('queueView: rows keep the CLI order, states and reasons', async () => {
  const got = ok({ entries: [{ ...ENTRY, ticket: 'B', state: 'needs-you', position: null }, ENTRY] })
  expect(got.rows).toEqual([
    { ticket: 'B', state: 'needs-you', position: null, title: 'A thing', why: 'because' },
    { ticket: 'CON-1', state: 'ready', position: 1, title: 'A thing', why: 'because' },
  ])
  expect([got.busy, got.lanes, got.warning]).toEqual([1, 2, null])
})

test('queueView: no field is an older CLI; an error or a wrong shape is unreadable', async () => {
  expect(queueView(undefined)).toEqual({ kind: 'none' })
  expect(queueView({ error: 'cannot read the queue file: bad' })).toEqual({ kind: 'error', error: 'cannot read the queue file: bad' })
  const bad = [null, 3, 'x', [], {}, { entries: {} }, { entries: [null] }, { entries: [ENTRY, { ticket: 'X' }] },
    { entries: [{ state: 'ready' }] }, { entries: [{ ...ENTRY, state: 7 }] }, { error: { toString: 1 } }]
  for (const raw of bad) expect(queueView(raw)).toEqual({ kind: 'error', error: 'unexpected shape' })
})

test('queueView: missing or wrong-typed fields are dropped, never passed on', async () => {
  const got = ok({ busy: '1', lanes: undefined, merge_check_error: 4, entries: [{ ticket: 'X', state: 'held', position: 'a', title: 5 }] })
  expect(got).toEqual({ kind: 'ok', busy: null, lanes: null, warning: null, rows: [{ ticket: 'X', state: 'held', position: null, title: '', why: '' }] })
})

test('queueView: control characters are cleaned out', async () => {
  const got = ok({ merge_check_error: 'no\nbase', entries: [{ ...ENTRY, title: 'a\u001b[31mb', state_why: 'c\r\n\u009bd' }] })
  expect([got.rows[0]!.title, got.rows[0]!.why, got.warning]).toEqual(['a [31mb', 'c d', 'no base'])
})

test('closedRows: every live row, the first five planned, nothing landed', async () => {
  const row = (ticket: string, state: string, position: number | null = null): QueueRow => ({ ticket, state, position, title: '', why: '' })
  const rows = [row('L1', 'running'), row('L2', 'needs-you'), ...[1, 2, 3, 4, 5, 6, 7].map(n => row(`P${n}`, 'ready', n)), row('D', 'landed')]
  expect(closedRows(rows).map(r => r.ticket)).toEqual(['L1', 'L2', 'P1', 'P2', 'P3', 'P4', 'P5'])
})

test('fingerprint: a queue-only change changes it', async () => {
  const before = queueView(view())
  expect(fingerprint([], null, 0, before)).toBe(fingerprint([], null, 0, queueView(view())))
  expect(fingerprint([], null, 0, queueView(view({ busy: 2 })))).not.toBe(fingerprint([], null, 0, before))
  expect(fingerprint([], null, 0, queueView(undefined))).not.toBe(fingerprint([], null, 0, before))
})
