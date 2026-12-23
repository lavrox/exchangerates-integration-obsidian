import type { RatesClient } from './client';
import { formatDetail, formatText } from './format';
import { parseLine } from './parse';
import type { Expression } from './types';

/** The text shown for a failure. Messages that already start with the service name are not given the name twice. */
export function describeError(error: unknown): string {
	const message = error instanceof Error ? error.message : 'Something went wrong.';
	return message.startsWith('exchangerates.dev') ? message : `exchangerates.dev: ${message}`;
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
		el.setText(describeError(error));
		el.addClass('exchangerates-dev-error');
	}
}

/**
 * The body of an `exchangerates` code block: one row per line that parses, a note for lines that do not.
 * The returned promise settles when every row is filled, so a renderer that waits (export to PDF) gets the finished text.
 */
export function renderBlock(el: HTMLElement, client: RatesClient, source: string, decimals: number): Promise<void> {
	const lines = source.split('\n').filter((line) => line.trim() !== '' && !line.trim().startsWith('#'));
	if (lines.length === 0) {
		el.createDiv({ cls: 'exchangerates-dev-error', text: 'exchangerates.dev: write one conversion per line, for example 100 USD to EUR.' });
		return Promise.resolve();
	}
	const list = el.createEl('ul', { cls: 'exchangerates-dev-list' });
	const work: Promise<void>[] = [];
	for (const line of lines) {
		const item = list.createEl('li');
		const expression = parseLine(line);
		if (!expression) {
			item.addClass('exchangerates-dev-error');
			item.setText(`Cannot read "${line.trim()}". Try 100 USD to EUR, or USD EUR on 2026-12-18.`);
			continue;
		}
		item.setText('…');
		work.push(renderInto(item, client, expression, decimals));
	}
	return Promise.all(work).then(() => undefined);
}
