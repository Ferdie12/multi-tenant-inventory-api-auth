function connectionTarget(value: string | undefined, label: string): { database: string } {
  if (!value) throw new Error(`${label} is required`);

  let url;
  try {
    url = new URL(value);
  } catch {
    throw new Error(`${label} must be a valid PostgreSQL URL`);
  }

  const database = decodeURIComponent(url.pathname.replace(/^\/+/, ""));
  if (!url.hostname || !database) {
    throw new Error(`${label} must include a host and database name`);
  }

  return { database: database.toLowerCase() };
}

export function safeTestDatabaseUrl(environment: NodeJS.ProcessEnv = process.env): string {
  const app = connectionTarget(environment.DATABASE_URL, "DATABASE_URL");
  const testDatabaseUrl = environment.TEST_DATABASE_URL;
  const test = connectionTarget(testDatabaseUrl, "TEST_DATABASE_URL");

  if (app.database === test.database) {
    throw new Error("Tests require a different PostgreSQL database from DATABASE_URL");
  }
  if (!test.database.includes("test")) {
    throw new Error("TEST_DATABASE_URL database name must contain 'test'");
  }

  return testDatabaseUrl as string;
}
