import { config } from 'dotenv';
import { createConnection } from 'mysql2/promise';
import { readFileSync } from 'fs';
import { resolve } from 'path';
config({ path: '.env.local' });
config();

async function main() {
  const connection = await createConnection({
    host: process.env.MYSQL_HOST, port: Number(process.env.MYSQL_PORT || 3306),
    user: process.env.MYSQL_USER, password: process.env.MYSQL_PASSWORD,
    database: process.env.MYSQL_DATABASE, multipleStatements: true, charset: 'utf8mb4', timezone: 'Z',
    ssl: process.env.MYSQL_SSL === 'true' ? { rejectUnauthorized: false } : undefined,
  });
  await connection.query(readFileSync(resolve('server/database/schema.sql'), 'utf8'));
  const [rows] = await connection.query(
    `SELECT COUNT(*) AS total FROM information_schema.tables WHERE table_schema = DATABASE()`,
  );
  console.log('schema applied; tables:', (rows as { total: number }[])[0]?.total);
  await connection.end();
}
main().catch((error) => { console.error('schema failed:', error.message); process.exit(1); });
