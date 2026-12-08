// @ts-ignore -- pg does not bundle TypeScript declarations.
import { Pool } from "pg";
declare const process: { env: Record<string, string | undefined> };

const pool = new Pool({
	host: process.env.DB_HOST,
	port: Number(process.env.DB_PORT ?? 5432),
	database: process.env.DB_NAME,
	user: process.env.DB_USER,
	password: process.env.DB_PASSWORD,
});

export async function connectToDatabase() {
	const client = await pool.connect();
	client.release();
	return pool;
}
