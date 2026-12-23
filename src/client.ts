import { ExchangeratesError } from './errors';
import { isIsoDate } from './parse';
import type { Conversion, Expression, HttpReply, RateTable, Transport } from './types';

export const BASE_URL = 'https://api.exchangerates.dev';

/** The first day of rate history. The API refuses anything earlier, so the plugin does not spend a request to find out. */
const FIRST_DAY = '1980-01-01';
const HOUR_MS = 60 * 60 * 1000;
/** After a failed call, the same call is not repeated for this long: a broken note must not use up the quota. */
const ERROR_MS = 60 * 1000;
const CODE_PATTERN = /^[A-Za-z0-9]{2,12}$/;

interface Entry {
	until: number;
	value?: RateTable;
	error?: ExchangeratesError;
}

export function cleanKey(key: string | null | undefined): string {
	const trimmed = (key ?? '').trim();
	if (!trimmed) throw new ExchangeratesError('Add your API key in the plugin settings.');
	// A key with a space or a line break would be rejected by the browser layer with a message that could repeat it.
	if (!/^[\x21-\x7e]+$/.test(trimmed)) {
		throw new ExchangeratesError('The API key has spaces, line breaks or stray characters. Paste it again in the plugin settings.');
	}
	return trimmed;
}

function asNumber(value: unknown): number | null {
	return typeof value === 'number' && Number.isFinite(value) ? value : null;
}

function errorFrom(reply: HttpReply): ExchangeratesError {
	const body = reply.json as { error?: { code?: unknown; message?: unknown } } | null;
	const code = typeof body?.error?.code === 'string' ? body.error.code : null;
	const message = typeof body?.error?.message === 'string' ? body.error.message : null;
	if (reply.status === 401) {
		return new ExchangeratesError('exchangerates.dev did not accept the API key. Check it in the plugin settings.', 401, code);
	}
	if (reply.status === 429) {
		const daily = (message ?? '').toLowerCase().includes('daily');
		return new ExchangeratesError(
			daily ? 'The daily request quota is used up.' : 'Too many requests at once. Try again in a minute.',
			429,
			code,
		);
	}
	if (message) return new ExchangeratesError(message, reply.status, code);
	return new ExchangeratesError(`exchangerates.dev answered with HTTP ${reply.status}.`, reply.status, code);
}

export class RatesClient {
	private readonly cache = new Map<string, Entry>();
	private readonly pending = new Map<string, Promise<RateTable>>();

	constructor(
		private readonly transport: Transport,
		private readonly getKey: () => string | null | undefined,
		private readonly now: () => number = () => Date.now(),
	) {}

	clear(): void {
		this.cache.clear();
	}

	/** All rates of one base currency, for today or for one past day. One request, kept for an hour (today) or for the session (past days). */
	table(base: string, date: string | null): Promise<RateTable> {
		const code = base.toUpperCase();
		if (!CODE_PATTERN.test(code)) return Promise.reject(new ExchangeratesError(`${base} is not a currency code.`));
		if (date !== null && !isIsoDate(date)) return Promise.reject(new ExchangeratesError(`${date} is not a date (use YYYY-MM-DD).`));
		if (date !== null && date < FIRST_DAY) return Promise.reject(new ExchangeratesError(`exchangerates.dev has no rates before ${FIRST_DAY}.`));
		const id = `${code}|${date ?? 'latest'}`;
		const hit = this.cache.get(id);
		if (hit && hit.until > this.now()) {
			if (hit.error) return Promise.reject(hit.error);
			if (hit.value) return Promise.resolve(hit.value);
		}
		const running = this.pending.get(id);
		if (running) return running;
		const promise = this.fetchTable(code, date, id).finally(() => this.pending.delete(id));
		this.pending.set(id, promise);
		return promise;
	}

	private async fetchTable(code: string, date: string | null, id: string): Promise<RateTable> {
		try {
			const key = cleanKey(this.getKey());
			const path = date ? `/v1/rates/historical/${code}/${date}` : `/v1/rates/latest/${code}`;
			const reply = await this.transport(`${BASE_URL}${path}`, { 'X-API-Key': key, Accept: 'application/json' });
			const body = reply.json as { success?: unknown; data?: Record<string, unknown> } | null;
			if (reply.status >= 400 || body?.success !== true || !body.data) throw errorFrom(reply);
			const table = this.toTable(code, body.data, date);
			// The latest table is a daily reference value: an hour is enough. A past day never changes.
			this.cache.set(id, { until: date ? Number.POSITIVE_INFINITY : this.now() + HOUR_MS, value: table });
			return table;
		} catch (caught) {
			const error =
				caught instanceof ExchangeratesError
					? caught
					: new ExchangeratesError('Could not reach exchangerates.dev. Check your connection.');
			// A missing or malformed key is fixed in settings: let the next render try again at once.
			if (error.status !== null || error.message.startsWith('exchangerates.dev answered')) {
				this.cache.set(id, { until: this.now() + ERROR_MS, error });
			}
			throw error;
		}
	}

	private toTable(code: string, data: Record<string, unknown>, date: string | null): RateTable {
		const raw = data.rates;
		if (typeof raw !== 'object' || raw === null) throw new ExchangeratesError('exchangerates.dev sent a reply without rates.');
		const rates: Record<string, number> = {};
		for (const [name, value] of Object.entries(raw)) {
			const rate = asNumber(value);
			if (rate !== null) rates[name.toUpperCase()] = rate;
		}
		const fallback: Record<string, string> = {};
		const rawFallback = data.fallback_dates;
		if (typeof rawFallback === 'object' && rawFallback !== null) {
			for (const [name, day] of Object.entries(rawFallback)) {
				if (typeof day === 'string') fallback[name.toUpperCase()] = day.slice(0, 10);
			}
		}
		const asOf = typeof data.as_of === 'string' ? data.as_of.slice(0, 10) : (date ?? '');
		return { base: code, asOf: date ?? asOf, rates, fallbackDates: fallback };
	}

	/** A rate, or a converted amount, from the base currency's table. */
	async convert(expression: Expression): Promise<Conversion> {
		const { from, to, amount, date } = expression;
		const table = await this.table(from, date);
		const rate = from === to ? 1 : table.rates[to];
		if (rate === undefined) throw new ExchangeratesError(`No ${from} to ${to} rate${date ? ` on ${date}` : ''}.`);
		return {
			from,
			to,
			amount,
			rate,
			result: amount === null ? null : amount * rate,
			asOf: table.asOf,
			rateDate: table.fallbackDates[to] ?? null,
			historical: date !== null,
		};
	}
}
