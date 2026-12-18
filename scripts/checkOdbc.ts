const { execFileSync } = require('node:child_process');

const supportedDrivers = [
	'ODBC Driver 18 for SQL Server',
	'ODBC Driver 17 for SQL Server',
];

try {
	const output = execFileSync(
		'powershell.exe',
		[
			'-NoProfile',
			'-ExecutionPolicy',
			'Bypass',
			'-Command',
			'Get-OdbcDriver | Select-Object -ExpandProperty Name',
		],
		{ encoding: 'utf8', windowsHide: true },
	);

	const installed = output
		.split(/\r?\n/)
		.map((driver) => driver.trim())
		.filter(Boolean);

	console.log('Installed ODBC drivers:');
	for (const driver of installed) {
		console.log(`- ${driver}`);
	}

	const supported = supportedDrivers.find((driver) => installed.includes(driver));
	if (!supported) {
		throw new Error(
			'Install Microsoft ODBC Driver 18 or 17 for SQL Server.',
		);
	}

	console.log(`SQL Server check passed: ${supported}`);
} catch (error) {
	console.error(
		error instanceof Error ? error.message : 'Unable to check ODBC drivers.',
	);
	process.exitCode = 1;
}
