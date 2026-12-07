'use client';

import { useEffect, useState } from 'react';

const SEARCH_HINTS = [
	{ prefix: 'Course + Faculty: ', query: 'cse225 muo' },
	{ prefix: 'Faculty + Day: ', query: 'tzf st' },
	{ prefix: 'Course + Faculty + Day: ', query: 'pol101 mnzz st' },
	{ prefix: 'Course + Day: ', query: 'his205 ra' },
	{ prefix: 'Course: ', query: 'mcj104' },
	{ prefix: 'Faculty: ', query: 'tmy' },
	{ prefix: 'Room: ', query: 'nac602' },
	{ prefix: 'Faculty + Room: ', query: 'iam nac210' },
	{ prefix: 'Course + Time: ', query: 'psy101l 01:00' },
	{ prefix: 'Course + Room: ', query: 'pol101 nac205' },
	{ prefix: 'Day + Time: ', query: 'ra 01:00' },
	{ prefix: 'Day + Room: ', query: 'ra nac406' },
];

const TYPE_MS = 65;
const DELETE_MS = 35;
const HOLD_FULL_MS = 1400;
const HOLD_EMPTY_MS = 220;

export function TypewriterPlaceholder() {
	const [hintIndex, setHintIndex] = useState(0);
	const [charCount, setCharCount] = useState(0);
	const [isDeleting, setIsDeleting] = useState(false);

	const current = SEARCH_HINTS[hintIndex];

	useEffect(() => {
		let delay = TYPE_MS;

		if (!isDeleting && charCount === current.query.length) {
			delay = HOLD_FULL_MS;
		} else if (isDeleting && charCount === 0) {
			delay = HOLD_EMPTY_MS;
		} else if (isDeleting) {
			delay = DELETE_MS;
		}

		const timer = setTimeout(() => {
			if (!isDeleting) {
				if (charCount < current.query.length) {
					setCharCount(c => c + 1);
				} else {
					setIsDeleting(true);
				}
			} else {
				if (charCount > 0) {
					setCharCount(c => c - 1);
				} else {
					setIsDeleting(false);
					setHintIndex(i => (i + 1) % SEARCH_HINTS.length);
				}
			}
		}, delay);

		return () => clearTimeout(timer);
	}, [charCount, isDeleting, current.query.length]);

	const typed = current.query.slice(0, charCount);

	return (
		<span aria-hidden="true" className="pointer-events-none select-none absolute left-12 right-10 sm:right-24 truncate text-slate-400 dark:text-slate-500">
			<span>{current.prefix}</span>
			<span>{typed}</span>
			<span className="inline-block w-[1.5px] h-[1.1em] align-[-0.18em] ml-[1px] bg-slate-400 dark:bg-slate-500 animate-pulse" />
		</span>
	);
}

