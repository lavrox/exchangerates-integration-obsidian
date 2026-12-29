/** A failure that is safe to show in a note: it never holds the API key. */
export class ExchangeratesError extends Error {
	status: number | null;
	code: string | null;

	constructor(message: string, status: number | null = null, code: string | null = null) {
		super(message);
		this.name = 'ExchangeratesError';
		this.status = status;
		this.code = code;
	}
}
