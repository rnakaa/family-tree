import { drizzle } from 'drizzle-orm/postgres-js';
import postgres from 'postgres';
import { env } from '../env.js';
import * as schema from './schema/index.js';

export type Database = ReturnType<typeof createDb>['db'];
/** トランザクションの中で渡される db。 */
export type Transaction = Parameters<Parameters<Database['transaction']>[0]>[0];
/** db でもトランザクションでも（1つのトランザクションにまとめたい書き込みに使う）。 */
export type Executor = Database | Transaction;

export function createDb(url = env().DATABASE_URL, max = env().DATABASE_POOL_MAX) {
  const client = postgres(url, { max, onnotice: () => {} });
  const db = drizzle(client, { schema, casing: 'snake_case' });
  return { db, client };
}

let singleton: ReturnType<typeof createDb> | null = null;

export function getDb(): Database {
  if (!singleton) singleton = createDb();
  return singleton.db;
}

export function getClient() {
  if (!singleton) singleton = createDb();
  return singleton.client;
}

export async function closeDb(): Promise<void> {
  if (singleton) {
    await singleton.client.end({ timeout: 5 });
    singleton = null;
  }
}

export { schema };
