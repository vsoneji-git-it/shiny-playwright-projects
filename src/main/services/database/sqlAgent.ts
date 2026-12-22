import sql from "mssql/msnodesqlv8.js";

export type SqlQueryParameters = Record<string, unknown>;

export async function dbconnection(
  connectionOptions: sql.config,
): Promise<sql.ConnectionPool> {
  const pool = new sql.ConnectionPool(connectionOptions);
  await pool.connect();
  return pool;
}

export async function dbquery(
  query: string,
  parameters: SqlQueryParameters,
  connectionOptions: sql.config,
): Promise<Record<string, unknown>[]> {
  const pool = await dbconnection(connectionOptions);
  try {
    const request = pool.request();
    for (const [name, value] of Object.entries(parameters)) {
      request.input(name, value);
    }
    const result = await request.query(query);
    return result.recordset as Record<string, unknown>[];
  } finally {
    await pool.close();
  }
}

export async function dbexecution(
  statement: string,
  parameters: SqlQueryParameters,
  connectionOptions: sql.config,
): Promise<number> {
  const pool = await dbconnection(connectionOptions);
  try {
    const transaction = new sql.Transaction(pool);
    await transaction.begin();
    try {
      const request = new sql.Request(transaction);
      for (const [name, value] of Object.entries(parameters)) {
        request.input(name, value);
      }
      const result = await request.query(statement);
      await transaction.rollback();
      return result.rowsAffected?.[0] ?? 0;
    } catch (error) {
      await transaction.rollback();
      throw error;
    }
  } finally {
    await pool.close();
  }
}

export async function getResults(
  query: string,
  parameters: SqlQueryParameters,
  connectionOptions: sql.config,
): Promise<Record<string, unknown>[]> {
  return dbquery(query, parameters, connectionOptions);
}

export class SQLAgent {
  readonly connectionOptions: sql.config;

  constructor(connectionOptions: sql.config) {
    this.connectionOptions = connectionOptions;
  }

  dbconnection(options = this.connectionOptions): Promise<sql.ConnectionPool> {
    return dbconnection(options);
  }

  dbquery(
    query: string,
    parameters: SqlQueryParameters = {},
    options = this.connectionOptions,
  ): Promise<Record<string, unknown>[]> {
    return dbquery(query, parameters, options);
  }

  dbexecution(
    statement: string,
    parameters: SqlQueryParameters = {},
    options = this.connectionOptions,
  ): Promise<number> {
    return dbexecution(statement, parameters, options);
  }

  getResults(
    query: string,
    parameters: SqlQueryParameters = {},
    options = this.connectionOptions,
  ): Promise<Record<string, unknown>[]> {
    return getResults(query, parameters, options);
  }
}
