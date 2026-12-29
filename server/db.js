import pg from "pg";
import dotenv from "dotenv";

dotenv.config({ path: ".env.taskpilot" });
dotenv.config();

const { Pool } = pg;

export const pool = process.env.DATABASE_URL
  ? new Pool({
      connectionString: process.env.DATABASE_URL,
      max: 3,
      idleTimeoutMillis: 10000,
      connectionTimeoutMillis: 15000,
      ...(process.env.CI ? { statement_timeout: 15000, query_timeout: 18000 } : {})
    })
  : null;

export async function withUserContext(authSubject, callback) {
  if (!pool) throw new Error("DATABASE_URL is not configured.");
  if (typeof authSubject !== "string" || !authSubject) throw new Error("A verified identity is required.");
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    await client.query("SELECT set_config('taskpilot.auth_subject', $1, true)", [authSubject]);
    const result = await callback(client);
    await client.query("COMMIT");
    return result;
  } catch (error) {
    await client.query("ROLLBACK").catch(() => {});
    throw error;
  } finally {
    client.release();
  }
}

export async function verifyDatabaseConnection() {
  if (!pool) throw new Error("DATABASE_URL is not configured.");
  await pool.query("SELECT 1");
  return true;
}
