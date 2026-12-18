import type sql from "mssql/msnodesqlv8.js";

export interface SqlAgentOptions {
  server?: string;
  database?: string;
}

function requireEnvironmentValue(
  name: string,
  value: string | undefined,
): string {
  if (!value) {
    throw new Error(`Set ${name} before running the SQL database test.`);
  }
  return value;
}

export function getSqlConnectionOptions(
  options: SqlAgentOptions = {},
): sql.config {
  const configuredServer = requireEnvironmentValue(
    "SQL_SERVER",
    options.server ?? process.env.SQL_SERVER,
  );
  const database = requireEnvironmentValue(
    "SQL_DATABASE",
    options.database ?? process.env.SQL_DATABASE,
  );
  const instanceMatch = /^([^\\]+)(?:\\([^\\]+))?$/.exec(configuredServer);
  if (!instanceMatch) {
    throw new Error(
      "SQL_SERVER must be a server name optionally followed by \\instance.",
    );
  }
  const [, server, instanceName] = instanceMatch;

  return {
    server,
    database,
    driver: process.env.SQL_ODBC_DRIVER ?? "ODBC Driver 18 for SQL Server",
    ...(instanceName ? {} : { port: 1433 }),
    options: {
      trustedConnection: true,
      ...(instanceName ? { instanceName } : {}),
      encrypt: process.env.SQL_ENCRYPT === "true",
      trustServerCertificate:
        process.env.SQL_TRUST_SERVER_CERTIFICATE === "true",
    },
  };
}
