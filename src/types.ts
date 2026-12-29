/** One reply from the API, as the client needs it. */
export interface HttpReply {
	status: number;
	json: unknown;
}

/** Sends one GET request. The plugin passes Obsidian's `requestUrl`; the tests pass a fake. */
export type Transport = (url: string, headers: Record<string, string>) => Promise<HttpReply>;

export interface RateTable {
	base: string;
	/** The day of the rates, as YYYY-MM-DD. */
	asOf: string;
	rates: Record<string, number>;
	/** Currencies whose rate is from an earlier day than `asOf`, with that day. */
	fallbackDates: Record<string, string>;
}

export interface Conversion {
	from: string;
	to: string;
	amount: number | null;
	rate: number;
	/** `amount` times `rate`, or null when no amount was asked for. */
	result: number | null;
	asOf: string;
	/** The earlier day the rate really comes from, when the day asked for had none. */
	rateDate: string | null;
	/** True when the rate came from a past day, not the latest table. */
	historical: boolean;
}

export interface Expression {
	from: string;
	to: string;
	amount: number | null;
	date: string | null;
}

export interface XrSettings {
	/** The name of the secret that holds the API key (the key itself is in Obsidian's secret storage). */
	apiKeySecret: string;
	decimals: number;
}
