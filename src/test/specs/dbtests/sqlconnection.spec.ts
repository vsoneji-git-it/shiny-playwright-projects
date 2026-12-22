import { test, expect } from '@playwright/test';
// @ts-ignore -- mssql does not bundle TypeScript declarations.
import sql from 'mssql';

test('connects to the local SQL Server', async () => {
	test.skip(
		process.env.SQL_INTEGRATION !== '1',
		'Set SQL_INTEGRATION=1 to run against a SQL Server',
	);

	const {
		SQL_HOST: server,
		SQL_USERNAME: user,
		SQL_PASSWORD: password,
		SQL_DATABASE: database,
	} = process.env;

	if (!server || !user || !password || !database) {
		throw new Error('Set SQL_HOST, SQL_USERNAME, SQL_PASSWORD, and SQL_DATABASE before running this test.');
	}

	const pool = new sql.ConnectionPool({
		server,
		port: Number(process.env.SQL_PORT ?? 1433),
		user,
		password,
		database,
		options: {
			encrypt: process.env.SQL_ENCRYPT === 'true',
			trustServerCertificate: process.env.SQL_TRUST_SERVER_CERTIFICATE === 'true',
		},
	});

	try {
		await pool.connect();
		const result = await pool.request().query('SELECT 1 AS connection_check');
		expect(result.recordset[0]?.connection_check).toBe(1);
	} finally {
		await pool.close();
	}
});
