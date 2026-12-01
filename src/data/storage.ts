import Dexie, { type Table } from 'dexie'
import { applyCommand, CommandError, commandFingerprint } from '../domain/commands'
import { emptyState } from '../domain/finance'
import type { Command, QueueableExpense, State } from '../domain/types'
import { seedDemo } from './seed'

type DemoId = 'sample' | 'fresh'
interface DemoWorkspace { id: DemoId; state: State; journal: Record<string, string> }

export interface QueuedExpense {
  userId: string
  id: string
  command: QueueableExpense
  createdAt: number
  status: 'pending' | 'failed'
  error?: string
}

class PockoStorage extends Dexie {
  demo!: Table<DemoWorkspace, DemoId>
  queue!: Table<QueuedExpense, [string, string]>

  constructor() {
    super('pocko')
    this.version(1).stores({ demo: '&id', queue: '[userId+id], userId' })
  }
}

const db = new PockoStorage()

async function workspace(id: DemoId): Promise<DemoWorkspace> {
  const existing = await db.demo.get(id)
  if (existing) return existing
  const created = { id, state: id === 'sample' ? seedDemo() : emptyState(), journal: {} }
  await db.demo.add(created)
  return created
}

export function demoSnapshot(id: DemoId): Promise<State> {
  return db.transaction('rw', db.demo, async () => (await workspace(id)).state)
}

export function demoCommand(id: DemoId, command: Command): Promise<State> {
  return db.transaction('rw', db.demo, async () => {
    const current = await workspace(id)
    const fingerprint = commandFingerprint(command)
    if (current.journal[command.id]) {
      if (current.journal[command.id] !== fingerprint) throw new CommandError('That entry has already been saved with different details.')
      return current.state
    }
    current.state = applyCommand(current.state, command)
    current.journal[command.id] = fingerprint
    await db.demo.put(current)
    return current.state
  })
}

export async function queuedExpenses(userId: string): Promise<QueuedExpense[]> {
  const rows = await db.queue.where('userId').equals(userId).toArray()
  return rows.sort((a, b) => a.createdAt - b.createdAt || a.id.localeCompare(b.id))
}

export async function enqueueExpense(userId: string, command: QueueableExpense) {
  await db.transaction('rw', db.queue, async () => {
    const existing = await db.queue.get([userId, command.id])
    if (existing) {
      if (commandFingerprint(existing.command) !== commandFingerprint(command)) throw new CommandError('That expense has already been queued with different details.')
      return
    }
    await db.queue.add({ userId, id: command.id, command, createdAt: Date.now(), status: 'pending' })
  })
}

export async function discardExpense(userId: string, id: string) {
  await db.queue.delete([userId, id])
}

export async function retryFailedExpenses(userId: string) {
  await db.queue.where('userId').equals(userId).filter(item => item.status === 'failed').modify(row => {
    row.status = 'pending'
    delete row.error
  })
}

export async function flushExpenses(userId: string, send: (command: QueueableExpense) => Promise<void>, transient: (error: unknown) => boolean) {
  async function flush() {
    for (const row of await queuedExpenses(userId)) {
      if (row.status === 'failed') continue
      try {
        await send(row.command)
        await discardExpense(userId, row.id)
      } catch (error) {
        if (transient(error)) break
        const message = error instanceof Error ? error.message : 'Check the expense details before retrying.'
        await db.queue.update([userId, row.id], { status: 'failed', error: message })
      }
    }
  }
  if (navigator.locks) await navigator.locks.request(`pocko-expense-queue-${userId}`, flush)
  else await flush()
}
