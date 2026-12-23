// Obsidian adds these helpers to every DOM element; jsdom does not have them.
interface Opts {
	cls?: string;
	text?: string;
}

function apply(el: HTMLElement, o?: Opts | string): void {
	if (typeof o === 'string') el.className = o;
	else if (o) {
		if (o.cls) el.className = o.cls;
		if (o.text) el.textContent = o.text;
	}
}

const proto = HTMLElement.prototype as unknown as Record<string, unknown>;
proto.empty = function (this: HTMLElement) {
	this.replaceChildren();
};
proto.setText = function (this: HTMLElement, text: string) {
	this.textContent = text;
};
proto.setAttr = function (this: HTMLElement, name: string, value: string) {
	this.setAttribute(name, value);
};
proto.addClass = function (this: HTMLElement, name: string) {
	this.classList.add(name);
};
proto.createEl = function (this: HTMLElement, tag: string, o?: Opts) {
	const el = document.createElement(tag);
	apply(el, o);
	this.appendChild(el);
	return el;
};
proto.createDiv = function (this: HTMLElement, o?: Opts) {
	return (this as unknown as { createEl: (t: string, o?: Opts) => HTMLElement }).createEl('div', o);
};
(globalThis as unknown as Record<string, unknown>).createSpan = (o?: Opts) => {
	const el = document.createElement('span');
	apply(el, o);
	return el;
};
