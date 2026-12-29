import { test, expect } from '@playwright/test';
import { getSqlConnectionOptions } from '../../config/DatabaseConfig';
import { SQLAgent } from '../../../main/services/database/sqlAgent';

const databaseConfigured = Boolean(
	process.env.SQL_SERVER && process.env.SQL_DATABASE,
);

test.describe('SQL Agent', () => {
	test('builds an Integrated Security connection without credentials', () => {
		const options = getSqlConnectionOptions({
			server: 'sql-test.example.invalid',
			database: 'test_database',
		});

		expect(options.server).toBe('sql-test.example.invalid');
		expect(options.database).toBe('test_database');
		expect(options.driver).toBe('ODBC Driver 18 for SQL Server');
		expect(options.options?.trustedConnection).toBe(true);
		expect(options).not.toHaveProperty('user');
		expect(options).not.toHaveProperty('password');
	});

	test('parses a named SQL Server instance', () => {
		const options = getSqlConnectionOptions({
			server: 'localhost\\SQLEXPRESS',
			database: 'master',
		});

		expect(options.server).toBe('localhost');
		expect(options.options?.instanceName).toBe('SQLEXPRESS');
		expect(options.port).toBeUndefined();
	});

	test('returns named SQL query rows', async () => {
		test.skip(
			!databaseConfigured,
			'Set SQL_SERVER and SQL_DATABASE to run the live SQL check.',
		);

		const agent = new SQLAgent(getSqlConnectionOptions());
		const rows = await agent.getResults('SELECT 1 AS connection_check');

		expect(rows).toHaveLength(1);
		expect(rows[0].connection_check).toBe(1);
	});

	test('returns rows from dbo.TestOrders', async () => {
		test.skip(
			!databaseConfigured,
			'Set SQL_SERVER and SQL_DATABASE to run the live SQL validations.',
		);

		const rows = await new SQLAgent(getSqlConnectionOptions()).getResults(
			'SELECT * FROM dbo.TestOrders;',
		);
		expect(rows.length, 'Expected dbo.TestOrders to contain rows.').toBeGreaterThan(0);
	});

	test('returns unshipped orders from dbo.TestOrders', async () => {
		test.skip(
			!databaseConfigured,
			'Set SQL_SERVER and SQL_DATABASE to run the live SQL validations.',
		);

		const rows = await new SQLAgent(getSqlConnectionOptions()).getResults(
			'SELECT * FROM dbo.TestOrders WHERE ShipDate IS NULL;',
		);
		expect(rows.length, 'Expected at least one unshipped order.').toBeGreaterThan(0);
		expect(rows.every((row) => row.ShipDate === null)).toBe(true);
	});

	test('returns sales totals by category', async () => {
		test.skip(
			!databaseConfigured,
			'Set SQL_SERVER and SQL_DATABASE to run the live SQL validations.',
		);

		const rows = await new SQLAgent(getSqlConnectionOptions()).getResults(
			`SELECT Category, SUM(Quantity * UnitPrice) AS SalesTotal
FROM dbo.TestOrders
WHERE OrderStatus <> 'Cancelled'
GROUP BY Category
ORDER BY SalesTotal DESC;`,
		);

		expect(rows.length, 'Expected sales totals for at least one category.').toBeGreaterThan(0);
		expect(rows.every((row) => typeof row.Category === 'string')).toBe(true);
		expect(rows.every((row) => typeof row.SalesTotal === 'number')).toBe(true);
	});
});
