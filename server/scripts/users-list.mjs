// Dump every registered user in the database to the terminal.
//
//   npm run users:list          # shows a truncated password hash
//   npm run users:list -- --full  # shows the full bcrypt hash
//
// The passwords themselves are NOT stored — only the bcrypt hash, which
// cannot be reversed to plaintext. This script is just for you to confirm
// who has signed up.
import { applySchema } from '../db/schema.js';
import { users, client } from '../db/connection.js';

await applySchema();

const rows = await users
  .find({}, { projection: { email: 1, display_name: 1, password_hash: 1, created_at: 1 } })
  .sort({ created_at: 1 })
  .toArray();

if (!rows.length) {
  console.log('No users registered yet.');
  await client.close();
  process.exit(0);
}

const full = process.argv.includes('--full');
const trunc = (s) => (full || !s || s.length <= 30) ? s : `${s.slice(0, 20)}…${s.slice(-6)}`;

console.log(`\n${rows.length} user${rows.length === 1 ? '' : 's'} registered:\n`);
for (const u of rows) {
  console.log(`  ${u._id}  ${u.email}`);
  console.log(`      name:  ${u.display_name}`);
  console.log(`      hash:  ${trunc(u.password_hash)}`);
  console.log(`      since: ${u.created_at?.toISOString?.() || u.created_at}`);
  console.log();
}
await client.close();
process.exit(0);
