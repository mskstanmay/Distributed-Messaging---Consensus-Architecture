import { Pool } from "pg";

export interface PostgresConfig {
  connectionString: string;
  applicationName: string;
}

export function createPostgresPool(config: PostgresConfig): Pool {
  return new Pool({
    connectionString: config.connectionString,
    application_name: config.applicationName,
  });
}
