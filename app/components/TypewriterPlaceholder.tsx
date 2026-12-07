'use client';

import { useEffect, useState } from 'react';

const SEARCH_HINTS = [
	{ query: 'cse225 muo', label: 'Course + Faculty' },
	{ query: 'tzf st', label: 'Faculty + Day' },
	{ query: 'pol101 mnzz st', label: 'Course + Faculty + Day' },
	{ query: 'his205 ra', label: 'Course + Day' },
	{ query: 'png nac313', label: 'Faculty + Room' },
	{ query: 'psy101l 01:00', label: 'Course + Time' },
	{ query: 'pol101 nac205', label: 'Course + Room' },
	{ query: 'ra 01:00', label: 'Day + Time' },
	{ query: 'ra nac406', label: 'Day + Room' },
];

const HOLD_MS = 2600;
const FADE_MS = 320;

export function TypewriterPlaceholder() {
	const [hintIndex, setHintIndex] = useState(0);
	const [visible, setVisible] = useState(true);

	useEffect(() => {
		let swapTimer: ReturnType<typeof setTimeout>;
		const cycleTimer = setTimeout(() => {
			setVisible(false);
			swapTimer = setTimeout(() => {
				setHintIndex(i => (i + 1) % SEARCH_HINTS.length);
				setVisible(true);
			}, FADE_MS);
		}, HOLD_MS);

		return () => {
			clearTimeout(cycleTimer);
			clearTimeout(swapTimer);
		};
	}, [hintIndex]);

	const current = SEARCH_HINTS[hintIndex];

	return (
		<span aria-hidden="true" className={`pointer-events-none select-none absolute left-12 right-10 sm:right-24 truncate transition-all duration-300 ease-in-out ${visible ? 'opacity-100 blur-0 translate-y-0' : 'opacity-0 blur-[2px] translate-y-0.5'}`}>
			<span className="font-mono text-[13px] sm:text-sm text-slate-500 dark:text-slate-400">{current.query}</span>
			<span className="ml-2 text-xs text-slate-400/80 dark:text-slate-500/90">({current.label})</span>
		</span>
	);
}

