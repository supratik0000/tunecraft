// MongoDB is schemaless, so "applying the schema" here just means creating
// the indexes the app depends on. Named applySchema() for parity with the
// v0 SQL layer so server/index.js doesn't have to change.
import { ensureIndexes } from './connection.js';

export async function applySchema() {
  await ensureIndexes();
}
