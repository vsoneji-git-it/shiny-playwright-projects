import sql from 'mssql/msnodesqlv8';

export type SqlQueryParameters = Record<string, unknown>;

export interface SqlAgentOptions {
	server?: string;
	database?: string;
}

function requireEnvironmentValue(name: string, value: string | undefined): string {
	if (!value) {
		throw new Error(`Set ${name} before running the SQL database test.`);
	}
	return value;
}

export function getSqlConnectionOptions(options: SqlAgentOptions = {}): sql.config {
	const configuredServer = requireEnvironmentValue(
		'SQL_SERVER',
		options.server ?? process.env.SQL_SERVER,
	);
	const database = requireEnvironmentValue(
		'SQL_DATABASE',
		options.database ?? process.env.SQL_DATABASE,
	);
	const instanceMatch = /^([^\\]+)(?:\\([^\\]+))?$/.exec(configuredServer);
	if (!instanceMatch) {
		throw new Error('SQL_SERVER must be a server name optionally followed by \\instance.');
	}
	const [, server, instanceName] = instanceMatch;

	return {
		server,
		database,
		driver: process.env.SQL_ODBC_DRIVER ?? 'ODBC Driver 18 for SQL Server',
		...(instanceName ? {} : { port: 1433 }),
		options: {
			trustedConnection: true,
			...(instanceName ? { instanceName } : {}),
			encrypt: process.env.SQL_ENCRYPT === 'true',
			trustServerCertificate:
				process.env.SQL_TRUST_SERVER_CERTIFICATE === 'true',
		},
	};
}

export async function dbconnection(
	options: SqlAgentOptions = {},
): Promise<sql.ConnectionPool> {
	const pool = new sql.ConnectionPool(getSqlConnectionOptions(options));
	await pool.connect();
	return pool;
}

export async function dbquery(
	query: string,
	parameters: SqlQueryParameters = {},
	options: SqlAgentOptions = {},
): Promise<Record<string, unknown>[]> {
	const pool = await dbconnection(options);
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
	parameters: SqlQueryParameters = {},
	options: SqlAgentOptions = {},
): Promise<number> {
	const pool = await dbconnection(options);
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
	parameters: SqlQueryParameters = {},
	options: SqlAgentOptions = {},
): Promise<Record<string, unknown>[]> {
	return dbquery(query, parameters, options);
}

export class SQLAgent {
	dbconnection(options: SqlAgentOptions = {}): Promise<sql.ConnectionPool> {
		return dbconnection(options);
	}

	dbquery(
		query: string,
		parameters: SqlQueryParameters = {},
		options: SqlAgentOptions = {},
	): Promise<Record<string, unknown>[]> {
		return dbquery(query, parameters, options);
	}

	dbexecution(
		statement: string,
		parameters: SqlQueryParameters = {},
		options: SqlAgentOptions = {},
	): Promise<number> {
		return dbexecution(statement, parameters, options);
	}

	getResults(
		query: string,
		parameters: SqlQueryParameters = {},
		options: SqlAgentOptions = {},
	): Promise<Record<string, unknown>[]> {
		return getResults(query, parameters, options);
	}
}
