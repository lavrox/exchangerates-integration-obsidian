import type { RatesClient } from './client';
import { formatDetail, formatText } from './format';
import { parseLine } from './parse';
import type { Expression } from './types';

function describeError(error: unknown): string {
	return error instanceof Error ? error.message : 'Something went wrong.';
}

/** Fills `el` with the result of one expression, or with a short error. Never throws. */
export async function renderInto(el: HTMLElement, client: RatesClient, expression: Expression, decimals: number): Promise<void> {
	try {
		const conversion = await client.convert(expression);
		el.empty();
		el.setText(formatText(conversion, decimals));
		el.setAttr('title', formatDetail(conversion, decimals));
		el.addClass('exchangerates-dev-result');
	} catch (error) {
		el.empty();
		el.setText(`exchangerates.dev: ${describeError(error)}`);
		el.addClass('exchangerates-dev-error');
	}
}

/** The body of an `exchangerates` code block: one row per line that parses, a note for lines that do not. */
export function renderBlock(el: HTMLElement, client: RatesClient, source: string, decimals: number): void {
	const lines = source.split('\n').filter((line) => line.trim() !== '' && !line.trim().startsWith('#'));
	if (lines.length === 0) {
		el.createDiv({ cls: 'exchangerates-dev-error', text: 'exchangerates.dev: write one conversion per line, for example 100 USD to EUR.' });
		return;
	}
	const list = el.createEl('ul', { cls: 'exchangerates-dev-list' });
	for (const line of lines) {
		const item = list.createEl('li');
		const expression = parseLine(line);
		if (!expression) {
			item.addClass('exchangerates-dev-error');
			item.setText(`Cannot read "${line.trim()}". Try 100 USD to EUR, or USD EUR on 2026-12-18.`);
			continue;
		}
		item.setText('…');
		void renderInto(item, client, expression, decimals);
	}
}
