import 'dotenv/config';
import { pool, seedDatabase } from './pool.js';

async function run() {
  const client = await pool.connect();
  try {
    await seedDatabase(client);
    console.log('PostgreSQL schema applied and seed data upserted successfully.');
  } finally {
    client.release();
    await pool.end();
  }
}

run().catch((err) => {
  console.error('Failed to seed PostgreSQL:', err.message);
  process.exit(1);
});
