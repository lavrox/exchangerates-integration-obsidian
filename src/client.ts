import { ExchangeratesError } from './errors';
import { isIsoDate } from './parse';
import type { Conversion, Expression, HttpReply, RateTable, Transport } from './types';

export const BASE_URL = 'https://api.exchangerates.dev';

/** The first day of rate history. The API refuses anything earlier, so the plugin does not spend a request to find out. */
const FIRST_DAY = '1980-01-01';
const HOUR_MS = 60 * 60 * 1000;
const DAY_MS = 24 * HOUR_MS;
/** After a failed call, the same call is not repeated for this long: a broken note must not use up the quota. */
const ERROR_MS = 60 * 1000;
/** A day this recent can still change. Older days are stable (the API documents two days). */
const SETTLE_DAYS = 2;
const CODE_PATTERN = /^[A-Za-z]{3}$/;

interface Entry {
	until: number;
	value?: RateTable;
	error?: ExchangeratesError;
}

/** A failure before any request was sent, such as a missing key. It is fixed in settings, so it is never remembered. */
class LocalError extends ExchangeratesError {}

export function cleanKey(key: string | null | undefined): string {
	const trimmed = (key ?? '').trim();
	if (!trimmed) throw new LocalError('Add your API key in the plugin settings.');
	// A key with a space or a line break would be rejected by the browser layer with a message that could repeat it.
	if (!/^[\x21-\x7e]+$/.test(trimmed)) {
		throw new LocalError('The API key has spaces, line breaks or stray characters. Paste it again in the plugin settings.');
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

/** The day, in UTC, before which a past day no longer changes. */
function settledBefore(now: number): string {
	return new Date(now - SETTLE_DAYS * DAY_MS).toISOString().slice(0, 10);
}

export class RatesClient {
	private readonly cache = new Map<string, Entry>();
	private readonly pending = new Map<string, Promise<RateTable>>();
	/** Counts clear() calls, so an answer to a request sent before the clear is not stored. */
	private generation = 0;
	/** After a 401 or a 429 nothing is sent for a minute, whatever the currency or day. */
	private blocked: { until: number; error: ExchangeratesError } | null = null;

	constructor(
		private readonly transport: Transport,
		private readonly getKey: () => string | null | undefined,
		private readonly now: () => number = () => Date.now(),
	) {}

	clear(): void {
		this.generation++;
		this.cache.clear();
		this.pending.clear();
		this.blocked = null;
	}

	/**
	 * All rates of one base currency, for today or for one past day. One request. The latest table, and a day that can still change,
	 * are kept for an hour; a settled past day is kept until the plugin reloads.
	 */
	table(base: string, date: string | null): Promise<RateTable> {
		const code = base.toUpperCase();
		if (!CODE_PATTERN.test(code)) return Promise.reject(new ExchangeratesError(`${base} is not a three-letter currency code.`));
		if (date !== null && !isIsoDate(date)) return Promise.reject(new ExchangeratesError(`${date} is not a date (use YYYY-MM-DD).`));
		if (date !== null && date < FIRST_DAY) return Promise.reject(new ExchangeratesError(`exchangerates.dev has no rates before ${FIRST_DAY}.`));
		const id = `${code}|${date ?? 'latest'}`;
		const hit = this.cache.get(id);
		if (hit && hit.until > this.now()) {
			if (hit.error) return Promise.reject(hit.error);
			if (hit.value) return Promise.resolve(hit.value);
		}
		if (this.blocked && this.blocked.until > this.now()) return Promise.reject(this.blocked.error);
		const running = this.pending.get(id);
		if (running) return running;
		const generation = this.generation;
		const promise = this.fetchTable(code, date, id, generation).finally(() => {
			if (this.pending.get(id) === promise) this.pending.delete(id);
		});
		this.pending.set(id, promise);
		return promise;
	}

	private async fetchTable(code: string, date: string | null, id: string, generation: number): Promise<RateTable> {
		let key: string;
		try {
			key = cleanKey(this.getKey());
		} catch (caught) {
			if (caught instanceof ExchangeratesError) throw caught;
			throw new LocalError('Could not read the API key from Obsidian secret storage.');
		}
		try {
			// 12 decimal places: the default is 6, which leaves a rate like 0.000038 with two significant digits.
			const path = `${date ? `/v1/rates/historical/${code}/${date}` : `/v1/rates/latest/${code}`}?decimal_places=12`;
			const reply = await this.transport(`${BASE_URL}${path}`, { 'X-API-Key': key, Accept: 'application/json' });
			const body = reply.json as { success?: unknown; data?: Record<string, unknown> } | null;
			if (reply.status >= 400 || body?.success !== true || !body.data) throw errorFrom(reply);
			const table = this.toTable(code, body.data, date);
			if (generation === this.generation) {
				// Today's table can change during the day; so can the last two days. Older days never change.
				const settled = date !== null && date < settledBefore(this.now());
				this.cache.set(id, { until: settled ? Number.POSITIVE_INFINITY : this.now() + HOUR_MS, value: table });
			}
			return table;
		} catch (caught) {
			const error =
				caught instanceof ExchangeratesError
					? caught
					: new ExchangeratesError('Could not reach exchangerates.dev. Check your connection.');
			if (generation === this.generation) {
				const until = this.now() + ERROR_MS;
				this.cache.set(id, { until, error });
				if (error.status === 401 || error.status === 429) this.blocked = { until, error };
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
		// A base other than USD can itself be older than the day of the table: the rate is as old as the older of the two.
		const days = [table.fallbackDates[from], table.fallbackDates[to]].filter((d): d is string => d !== undefined).sort();
		return {
			from,
			to,
			amount,
			rate,
			result: amount === null ? null : amount * rate,
			asOf: table.asOf,
			rateDate: days[0] ?? null,
			historical: date !== null,
		};
	}
}
