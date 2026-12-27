const HAS_ZONE = /(?:z|[+-]\d{2}:?\d{2})$/i;
const DATE_ONLY = /^\d{4}-\d{2}-\d{2}$/;

/**
 * A date and time as UTC text, or undefined when it is not one. n8n's date picker gives a time with no time zone, which
 * is read in the zone given, the workflow's own. One that names its time zone, as an expression usually does, keeps it.
 */
export function toUtc(value: string, timeZone: string): string | undefined {
	const text = DATE_ONLY.test(value) ? `${value}T00:00:00` : value;
	if (HAS_ZONE.test(text)) return isoOrUndefined(Date.parse(text));
	const clock = Date.parse(`${text}Z`);
	if (Number.isNaN(clock)) return undefined;
	// The offset at the clock time is right except near a clock change, where a second look settles it.
	const guess = clock - offsetAt(clock, timeZone);
	return isoOrUndefined(clock - offsetAt(guess, timeZone));
}

/** How far the zone's clocks are ahead of UTC at an instant, in milliseconds. */
function offsetAt(instant: number, timeZone: string): number {
	const parts = new Intl.DateTimeFormat('en-US', {
		timeZone,
		hourCycle: 'h23',
		year: 'numeric',
		month: 'numeric',
		day: 'numeric',
		hour: 'numeric',
		minute: 'numeric',
		second: 'numeric',
	}).formatToParts(instant);
	const of = (type: string) => Number(parts.find((part) => part.type === type)?.value);
	const shown = Date.UTC(
		of('year'),
		of('month') - 1,
		of('day'),
		of('hour'),
		of('minute'),
		of('second'),
	);
	return shown - Math.floor(instant / 1000) * 1000;
}

function isoOrUndefined(instant: number): string | undefined {
	return Number.isNaN(instant) ? undefined : new Date(instant).toISOString();
}
