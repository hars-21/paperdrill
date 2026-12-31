export function percentile(samples: number[], value: number): number {
	const sorted = samples.toSorted((a, b) => a - b);
	return sorted[Math.max(0, Math.ceil(sorted.length * value) - 1)] ?? 0;
}

export function formatLatency(samples: number[]) {
	return [0.5, 0.95, 0.99]
		.map((value) => `p${value * 100} ${percentile(samples, value).toFixed(1)} ms`)
		.join(" | ");
}

/** Run an operation `total` times with a fixed number in flight. Any failure stops the benchmark. */
export async function runLoad(
	total: number,
	concurrency: number,
	operation: (index: number) => Promise<unknown>,
) {
	const latencies: number[] = [];
	let next = 0;
	const startedAt = performance.now();

	async function worker() {
		while (next < total) {
			const index = next++;
			const operationStartedAt = performance.now();
			await operation(index);
			latencies.push(performance.now() - operationStartedAt);
		}
	}

	await Promise.all(Array.from({ length: Math.min(concurrency, total) }, worker));

	const elapsedMs = performance.now() - startedAt;
	return { latencies, perSecond: (total / elapsedMs) * 1000 };
}
