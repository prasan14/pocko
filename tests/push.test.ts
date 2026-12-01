import { readFile, readdir } from 'node:fs/promises'
import { PGlite } from '@electric-sql/pglite'
import { expect, test } from 'vitest'

const first = '10000000-0000-4000-8000-000000000001'
const second = '10000000-0000-4000-8000-000000000002'

test('only the service role can register push devices, and endpoints remain owner-bound', async () => {
  const db = await PGlite.create()
  try {
    await db.exec(`
      create role anon;
      create role authenticated;
      create role service_role bypassrls;
      create schema auth;
      create table auth.users (id uuid primary key);
      insert into auth.users values ('${first}'), ('${second}');
      create schema pocko_private;
      create function pocko_private.push_due(owner uuid, day date, after_review_time boolean)
      returns boolean language sql stable as $$ select owner = '${first}'::uuid $$;
    `)
    const migrations = new URL('../supabase/migrations/', import.meta.url)
    const path = (await readdir(migrations)).find(name => name.endsWith('_pocko_web_push.sql'))
    const migration = await readFile(new URL(path!, migrations), 'utf8')
    await db.exec(migration)

    async function register(owner: string, index: number) {
      const location = `https://fcm.googleapis.com/example/${index}`
      const result = await db.query<{ registered: boolean }>(
        'select public.pocko_register_push_device($1, $2, $3::jsonb) as registered',
        [owner, location, JSON.stringify({ endpoint: location })],
      )
      return result.rows[0].registered
    }

    await db.exec('set role authenticated')
    await expect(register(first, 1)).rejects.toThrow(/permission denied/)
    await expect(db.query('select endpoint from public.pocko_push_devices')).rejects.toThrow(/permission denied/)
    await expect(db.query('select endpoint from public.pocko_claim_push_devices()')).rejects.toThrow(/permission denied/)
    await db.exec('set role service_role')
    expect(await register(first, 1)).toBe(true)
    expect(await register(second, 1)).toBe(false)
    expect(await register(second, 2)).toBe(true)
    for (let index = 3; index < 12; index++) expect(await register(first, index)).toBe(true)
    expect(await register(first, 12)).toBe(false)
    expect(await register(first, 1)).toBe(true)
    const deliveries = await db.query<{ endpoint: string }>('select endpoint from public.pocko_claim_push_devices()')
    expect(deliveries.rows).toHaveLength(10)
    expect(deliveries.rows.map(row => row.endpoint)).not.toContain('https://fcm.googleapis.com/example/2')
    expect((await db.query('select endpoint from public.pocko_claim_push_devices()')).rows).toHaveLength(0)
  } finally {
    await db.close()
  }
}, 15_000)
