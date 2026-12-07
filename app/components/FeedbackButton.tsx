'use client';

import { Dialog, DialogClose, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from './ui/dialog';

import { useState } from 'react';

function FeedbackIcon({ className }: { className?: string }) {
	return (
		<svg className={className} fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
			<path strokeLinecap="round" strokeLinejoin="round" d="M8 10h.01M12 10h.01M16 10h.01M9 16H5a2 2 0 01-2-2V6a2 2 0 012-2h14a2 2 0 012 2v8a2 2 0 01-2 2h-5l-5 5v-5z" />
		</svg>
	);
}

function CloseIcon({ className }: { className?: string }) {
	return (
		<svg className={className} fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
			<path strokeLinecap="round" strokeLinejoin="round" d="M6 18L18 6M6 6l12 12" />
		</svg>
	);
}

function CheckIcon({ className }: { className?: string }) {
	return (
		<svg className={className} fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2.2}>
			<path strokeLinecap="round" strokeLinejoin="round" d="M5 13l4 4L19 7" />
		</svg>
	);
}

export function FeedbackButton() {
	const [open, setOpen] = useState(false);
	const [email, setEmail] = useState('');
	const [message, setMessage] = useState('');
	const [isSending, setIsSending] = useState(false);
	const [sent, setSent] = useState(false);
	const [error, setError] = useState<string | null>(null);

	const handleOpen = () => {
		setSent(false);
		setError(null);
		setOpen(true);
	};

	const handleSubmit = async (e: React.FormEvent) => {
		e.preventDefault();
		if (!message.trim() || isSending) return;

		setIsSending(true);
		setError(null);

		try {
			const res = await fetch('/api/feedback', {
				method: 'POST',
				headers: { 'Content-Type': 'application/json' },
				body: JSON.stringify({ email: email.trim(), message: message.trim() }),
			});
			const data = await res.json().catch(() => ({}));

			if (!res.ok) {
				setError(data.error || 'Failed to send feedback.');
				return;
			}

			setSent(true);
			setEmail('');
			setMessage('');
		} catch {
			setError('Network error. Please try again.');
		} finally {
			setIsSending(false);
		}
	};

	return (
		<>
			<button
				type="button"
				onClick={handleOpen}
				aria-label="Send bug report or feedback"
				title="Send bug report or feedback"
				className="fixed bottom-4 right-4 sm:bottom-6 sm:right-6 z-40 flex items-center justify-center h-11 w-11 rounded-full bg-white/90 dark:bg-slate-900/90 backdrop-blur-md border border-slate-200 dark:border-slate-700/80 text-cyan-600 dark:text-cyan-400 shadow-lg hover:shadow-xl hover:scale-105 hover:bg-white dark:hover:bg-slate-800 active:scale-95 transition-all cursor-pointer"
			>
				<FeedbackIcon className="h-5 w-5" />
			</button>

			<Dialog open={open} onOpenChange={setOpen}>
				<DialogContent>
					<DialogHeader>
						<div className="flex items-center gap-3">
							<div className={`flex h-10 w-10 items-center justify-center rounded-xl shrink-0 ${sent ? 'bg-emerald-500/15 dark:bg-emerald-500/20 text-emerald-600 dark:text-emerald-400' : 'bg-cyan-500/15 dark:bg-cyan-500/20 text-cyan-600 dark:text-cyan-400'}`}>{sent ? <CheckIcon className="h-5 w-5" /> : <FeedbackIcon className="h-5 w-5" />}</div>
							<div>
								<DialogTitle>{sent ? 'Feedback sent' : 'Bug Report / Feedback'}</DialogTitle>
								<DialogDescription>{sent ? 'Thanks for helping improve RDS4+' : 'Report an issue or suggest a feature'}</DialogDescription>
							</div>
						</div>
						<DialogClose className="p-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-500 hover:text-slate-800 dark:bg-slate-800 dark:text-slate-400 dark:hover:text-white dark:hover:bg-slate-700 transition-colors cursor-pointer" aria-label="Close">
							<CloseIcon className="w-4 h-4" />
						</DialogClose>
					</DialogHeader>

					{sent ? (
						<>
							<div className="px-5 sm:px-6 py-3 text-xs sm:text-sm text-slate-600 dark:text-slate-300">
								<div className="rounded-xl bg-emerald-500/10 dark:bg-emerald-500/15 p-3.5 text-emerald-800 dark:text-emerald-300 leading-relaxed">Your message has been delivered. If you left an email, I&apos;ll get back to you when needed.</div>
							</div>
							<DialogFooter>
								<DialogClose className="px-4 py-2 rounded-lg text-xs sm:text-sm font-semibold bg-cyan-600 hover:bg-cyan-700 text-white shadow-sm transition-all cursor-pointer">Done</DialogClose>
							</DialogFooter>
						</>
					) : (
						<form onSubmit={handleSubmit}>
							<div className="px-5 sm:px-6 py-3 space-y-3 text-xs sm:text-sm">
								<div className="space-y-1.5">
									<label htmlFor="feedback-email" className="block text-xs font-medium text-slate-600 dark:text-slate-300">
										Email <span className="text-slate-400 dark:text-slate-500">(optional)</span>
									</label>
									<input id="feedback-email" type="email" value={email} onChange={e => setEmail(e.target.value)} placeholder="you@northsouth.edu" className="w-full rounded-xl bg-slate-100 dark:bg-slate-800/80 border border-slate-200 dark:border-slate-700/70 px-3 py-2 text-xs sm:text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:border-cyan-500 focus:ring-2 focus:ring-cyan-500/20 outline-none transition-all" />
								</div>

								<div className="space-y-1.5">
									<label htmlFor="feedback-message" className="block text-xs font-medium text-slate-600 dark:text-slate-300">
										Message
									</label>
									<textarea id="feedback-message" rows={4} required maxLength={2000} value={message} onChange={e => setMessage(e.target.value)} placeholder={`"Hey, I'd like this feature...", "Data is not updated", "Something is broken..."`} className="w-full resize-none rounded-xl bg-slate-100 dark:bg-slate-800/80 border border-slate-200 dark:border-slate-700/70 px-3 py-2 text-xs sm:text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:border-cyan-500 focus:ring-2 focus:ring-cyan-500/20 outline-none transition-all" />
								</div>

								{error && <div className="rounded-xl bg-red-500/10 dark:bg-red-500/15 p-3 text-xs text-red-700 dark:text-red-300">{error}</div>}
							</div>

							<DialogFooter>
								<DialogClose className="px-4 py-2 rounded-lg text-xs sm:text-sm font-medium bg-slate-100 hover:bg-slate-200 text-slate-700 hover:text-slate-900 dark:bg-slate-800 dark:hover:bg-slate-700 dark:text-slate-300 dark:hover:text-white transition-all cursor-pointer">Cancel</DialogClose>
								<button type="submit" disabled={isSending || !message.trim()} className="px-4 py-2 rounded-lg text-xs sm:text-sm font-semibold bg-cyan-600 hover:bg-cyan-700 disabled:opacity-50 disabled:cursor-not-allowed text-white shadow-sm transition-all active:scale-95 cursor-pointer">
									{isSending ? 'Sending...' : 'Send'}
								</button>
							</DialogFooter>
						</form>
					)}
				</DialogContent>
			</Dialog>
		</>
	);
}

