import { readFile } from "node:fs/promises";
import path from "node:path";
import { createPostgresPool } from "./db";

async function main(): Promise<void> {
  const connectionString = process.env.POSTGRES_URL ?? "postgresql://postgres:postgres@localhost:5432/hcs_mesh";
  const pool = createPostgresPool({
    connectionString,
    applicationName: "hcs-mesh-migrator",
  });

  try {
    const sqlPath = path.join(__dirname, "migrations", "001_init.sql");
    const sql = await readFile(sqlPath, "utf8");
    await pool.query(sql);
    console.log("Applied PostgreSQL migrations.");
  } finally {
    await pool.end();
  }
}

void main();
