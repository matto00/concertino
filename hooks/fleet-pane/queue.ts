// Pure: the snapshot's `queue` field → what the "Up next" list draws. Order and states are the
// CLI's (lib/queue/state.js); nothing here works them out again. Never throws: the list may say it
// cannot be read, but it may not take the lanes away.
import type { QueueRow, QueueView } from '../../types'

/** As lib/cli/queue.js does: titles, reasons and questions come from files. */
const clean = (s: unknown): string => (typeof s === 'string' ? s.replace(/[\u0000-\u001f\u007f-\u009f]+/g, ' ') : '')
const record = (v: unknown): Record<string, unknown> | null =>
  v !== null && typeof v === 'object' && !Array.isArray(v) ? (v as Record<string, unknown>) : null
const count = (v: unknown): number | null => (typeof v === 'number' && Number.isFinite(v) ? v : null)

const unreadable = (error: string): QueueView => ({ kind: 'error', error })

export function queueView(raw: unknown): QueueView {
  if (raw === undefined) return { kind: 'none' }
  const queue = record(raw)
  if (!queue) return unreadable('unexpected shape')
  if (queue.error !== undefined) return unreadable(clean(queue.error) || 'unexpected shape')
  if (!Array.isArray(queue.entries)) return unreadable('unexpected shape')
  const rows: QueueRow[] = []
  // One bad row makes the whole queue unreadable, so the list never silently differs from the CLI's.
  for (const item of queue.entries as unknown[]) {
    const e = record(item)
    const ticket = clean(e?.ticket)
    const state = clean(e?.state)
    if (!e || !ticket || !state) return unreadable('unexpected shape')
    rows.push({ ticket, state, position: count(e.position), title: clean(e.title), why: clean(e.state_why) })
  }
  return {
    kind: 'ok', rows, busy: count(queue.busy), lanes: count(queue.lanes),
    warning: clean(queue.merge_check_error) || null,
  }
}

/** Planned entries drawn before the rest hide behind the more button. */
export const PLANNED_SHOWN = 5

/** The rows drawn while the list is closed: every live one and the first planned ones, in the given order. */
export function closedRows(rows: readonly QueueRow[]): QueueRow[] {
  let planned = 0
  return rows.filter(r => r.state === 'running' || r.state === 'needs-you' || (r.position != null && ++planned <= PLANNED_SHOWN))
}
