const companiesByGroup = [
	['Model developers & big tech', [
		'alphabet', 'amazon', 'anthropic', 'bria', 'cohere', 'google',
		'meta', 'microsoft', 'mistral ai', 'openai'
	]],
	['Search & discovery', ['brave', 'brave ai', 'naver', 'perplexity']],
	['Data, infrastructure & licensing', ['databricks', 'factiva/dow jones', 'prorata', 'snowflake']]
];

const groupByCompany = new Map(companiesByGroup.flatMap(([label, names]) =>
	names.map((name) => [name, label])
));

export function groupCompanies(companies) {
	const groups = new Map(companiesByGroup.map(([label]) => [label, []]));
	groups.set('Unclassified', []);

	for (const company of companies) {
		const label = groupByCompany.get(company.trim().toLowerCase()) ?? 'Unclassified';
		groups.get(label).push(company);
	}

	return [...groups].filter(([, options]) => options.length)
		.map(([label, options]) => ({ label, options }));
}
