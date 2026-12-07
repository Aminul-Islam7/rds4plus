'use client';

import { DEFAULT_LEGACY_SEMESTER_ID, DEFAULT_LEGACY_SEMESTER_LABEL, SEMESTER_SCOPED_KEYS, STORAGE_KEYS, getSemesterStorageKey, toSemesterId } from '../hooks/useTableState';
import { Dialog, DialogClose, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from './ui/dialog';
import { useRef, useState } from 'react';

import { useCourses } from '../context/CourseContext';

function DownloadIcon({ className }: { className?: string }) {
	return (
		<svg className={className} fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
			<path strokeLinecap="round" strokeLinejoin="round" d="M4 16v1a3 3 0 003 3h10a3 3 0 003-3v-1m-4-4l-4 4m0 0l-4-4m4 4V4" />
		</svg>
	);
}

function UploadIcon({ className }: { className?: string }) {
	return (
		<svg className={className} fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
			<path strokeLinecap="round" strokeLinejoin="round" d="M4 16v1a3 3 0 003 3h10a3 3 0 003-3v-1m-4-8l-4-4m0 0L8 8m4-4v12" />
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

function formatSemesterLabel(semesterId: string): string {
	return semesterId
		.split('-')
		.map(part => (part ? part[0].toUpperCase() + part.slice(1) : ''))
		.join(' ');
}

export function ExportImportButtons() {
	const { data, selectedSemester, setSemester } = useCourses();
	const fileInputRef = useRef<HTMLInputElement>(null);

	const [exportOpen, setExportOpen] = useState(false);
	const [exportDone, setExportDone] = useState(false);

	const [importOpen, setImportOpen] = useState(false);
	const [importResult, setImportResult] = useState<{ semesterLabel: string } | null>(null);
	const [importError, setImportError] = useState<string | null>(null);

	const activeSemesterId = selectedSemester || data?.meta.semesterId || 'spring-2027';
	const activeSemesterLabel = data?.meta.semester || formatSemesterLabel(activeSemesterId);

	const openExportModal = () => {
		setExportDone(false);
		setExportOpen(true);
	};

	const openImportModal = () => {
		setImportResult(null);
		setImportError(null);
		setImportOpen(true);
	};

	const handleConfirmExport = () => {
		const exportData: Record<string, string | null> = {
			semester: activeSemesterLabel,
			semesterId: activeSemesterId,
		};

		SEMESTER_SCOPED_KEYS.forEach(baseKey => {
			exportData[baseKey] = localStorage.getItem(getSemesterStorageKey(baseKey, activeSemesterId));
		});
		exportData[STORAGE_KEYS.HIDDEN_COLUMNS] = localStorage.getItem(STORAGE_KEYS.HIDDEN_COLUMNS);

		const blob = new Blob([JSON.stringify(exportData, null, 2)], { type: 'application/json' });
		const url = URL.createObjectURL(blob);
		const link = document.createElement('a');
		link.href = url;
		link.download = `rds4plus_${activeSemesterId}_${new Date().toISOString().split('T')[0]}.json`;
		document.body.appendChild(link);
		link.click();
		document.body.removeChild(link);
		URL.revokeObjectURL(url);
		setExportDone(true);
	};

	const handleChooseFile = () => {
		setImportError(null);
		fileInputRef.current?.click();
	};

	const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
		const file = e.target.files?.[0];
		e.target.value = '';
		if (!file) return;

		const reader = new FileReader();
		reader.onload = async event => {
			try {
				const raw = JSON.parse(event.target?.result as string);
				if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
					throw new Error('Invalid JSON structure.');
				}

				const importData = raw as Record<string, unknown>;
				const hasValidKey = Object.values(STORAGE_KEYS).some(k => k in importData);
				if (!hasValidKey) {
					throw new Error('File does not contain RDS4+ plan data.');
				}

				const rawSemesterId = typeof importData.semesterId === 'string' ? importData.semesterId.trim() : '';
				const rawSemesterLabel = typeof importData.semester === 'string' ? importData.semester.trim() : '';

				const targetSemesterId = rawSemesterId ? toSemesterId(rawSemesterId) : rawSemesterLabel ? toSemesterId(rawSemesterLabel) : DEFAULT_LEGACY_SEMESTER_ID;

				const knownLabel = data?.meta.availableSemesters?.find(s => s.id === targetSemesterId)?.label;
				const targetSemesterLabel = knownLabel || rawSemesterLabel || (targetSemesterId === DEFAULT_LEGACY_SEMESTER_ID ? DEFAULT_LEGACY_SEMESTER_LABEL : formatSemesterLabel(targetSemesterId));

				SEMESTER_SCOPED_KEYS.forEach(baseKey => {
					const val = importData[baseKey];
					if (typeof val === 'string') {
						localStorage.setItem(getSemesterStorageKey(baseKey, targetSemesterId), val);
					}
				});

				[STORAGE_KEYS.HIDDEN_COLUMNS, STORAGE_KEYS.HIDE_HELP].forEach(globalKey => {
					const val = importData[globalKey];
					if (typeof val === 'string') {
						localStorage.setItem(globalKey, val);
					}
				});

				if (targetSemesterId !== activeSemesterId) {
					const semesterExists = data?.meta.availableSemesters?.some(s => s.id === targetSemesterId);
					if (semesterExists) {
						await setSemester(targetSemesterId);
					}
				}

				window.dispatchEvent(new CustomEvent('rds4plus:storage-updated'));
				setImportError(null);
				setImportResult({ semesterLabel: targetSemesterLabel });
			} catch (err) {
				setImportResult(null);
				setImportError(err instanceof Error ? err.message : 'Failed to import data. Please check the file format.');
			}
		};
		reader.readAsText(file);
	};

	return (
		<>
			<input ref={fileInputRef} type="file" accept=".json" onChange={handleFileChange} className="hidden" />
			<div className="flex items-center h-8 rounded-lg bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 overflow-hidden shrink-0">
				<button type="button" onClick={openExportModal} className="flex items-center h-full gap-1.5 px-2.5 sm:px-3 text-xs font-medium hover:bg-slate-200 hover:text-slate-900 dark:hover:bg-slate-700 dark:hover:text-white transition-all cursor-pointer" title="Export your saved courses, faculties, stars, priorities, and view settings">
					<DownloadIcon className="h-3.5 w-3.5 shrink-0 text-slate-500 dark:text-slate-400" />
					<span>Export Plan</span>
				</button>
				<div className="w-px h-3.5 bg-slate-200 dark:bg-slate-700/80 shrink-0" />
				<button type="button" onClick={openImportModal} className="flex items-center h-full gap-1.5 px-2.5 sm:px-3 text-xs font-medium hover:bg-slate-200 hover:text-slate-900 dark:hover:bg-slate-700 dark:hover:text-white transition-all cursor-pointer" title="Import saved courses, faculties, stars, priorities, and view settings from a file">
					<UploadIcon className="h-3.5 w-3.5 shrink-0 text-slate-500 dark:text-slate-400" />
					<span>Import Plan</span>
				</button>
			</div>

			{/* Export Dialog */}
			<Dialog open={exportOpen} onOpenChange={setExportOpen}>
				<DialogContent>
					<DialogHeader>
						<div className="flex items-center gap-3">
							<div className={`flex h-10 w-10 items-center justify-center rounded-xl shrink-0 ${exportDone ? 'bg-emerald-500/15 dark:bg-emerald-500/20 text-emerald-600 dark:text-emerald-400' : 'bg-cyan-500/15 dark:bg-cyan-500/20 text-cyan-600 dark:text-cyan-400'}`}>{exportDone ? <CheckIcon className="h-5 w-5" /> : <DownloadIcon className="h-5 w-5" />}</div>
							<div>
								<DialogTitle>{exportDone ? 'Plan exported' : 'Export Plan'}</DialogTitle>
								<DialogDescription>{activeSemesterLabel}</DialogDescription>
							</div>
						</div>
						<DialogClose className="p-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-500 hover:text-slate-800 dark:bg-slate-800 dark:text-slate-400 dark:hover:text-white dark:hover:bg-slate-700 transition-colors cursor-pointer" aria-label="Close">
							<CloseIcon className="w-4 h-4" />
						</DialogClose>
					</DialogHeader>

					<div className="px-5 sm:px-6 py-3 space-y-3 text-xs sm:text-sm text-slate-600 dark:text-slate-300">
						{exportDone ? (
							<div className="rounded-xl bg-emerald-500/10 dark:bg-emerald-500/15 p-3.5 text-emerald-800 dark:text-emerald-300 leading-relaxed">
								Downloaded your <span className="font-semibold">{activeSemesterLabel}</span> backup JSON. Keep it safe to restore, share with friends or transfer your plan later.
							</div>
						) : (
							<div className="rounded-xl bg-slate-100 dark:bg-slate-800/60 p-3.5 space-y-1.5 leading-relaxed">
								<p>
									Downloads a JSON backup of your <span className="font-semibold text-slate-900 dark:text-white">{activeSemesterLabel}</span> starred sections, priorities, saved filters, and column settings.
								</p>
								<p className="text-xs text-slate-500 dark:text-slate-400">Semester metadata is included so future imports restore directly to {activeSemesterLabel}.</p>
							</div>
						)}
					</div>

					<DialogFooter>
						{exportDone ? (
							<DialogClose className="px-4 py-2 rounded-lg text-xs sm:text-sm font-semibold bg-cyan-600 hover:bg-cyan-700 text-white shadow-sm transition-all cursor-pointer">Done</DialogClose>
						) : (
							<>
								<DialogClose className="px-4 py-2 rounded-lg text-xs sm:text-sm font-medium bg-slate-100 hover:bg-slate-200 text-slate-700 hover:text-slate-900 dark:bg-slate-800 dark:hover:bg-slate-700 dark:text-slate-300 dark:hover:text-white transition-all cursor-pointer">Cancel</DialogClose>
								<button type="button" onClick={handleConfirmExport} className="px-4 py-2 rounded-lg text-xs sm:text-sm font-semibold bg-cyan-600 hover:bg-cyan-700 text-white shadow-sm transition-all active:scale-95 cursor-pointer">
									Download JSON
								</button>
							</>
						)}
					</DialogFooter>
				</DialogContent>
			</Dialog>

			{/* Import Dialog */}
			<Dialog open={importOpen} onOpenChange={setImportOpen}>
				<DialogContent>
					<DialogHeader>
						<div className="flex items-center gap-3">
							<div className={`flex h-10 w-10 items-center justify-center rounded-xl shrink-0 ${importResult ? 'bg-emerald-500/15 dark:bg-emerald-500/20 text-emerald-600 dark:text-emerald-400' : 'bg-cyan-500/15 dark:bg-cyan-500/20 text-cyan-600 dark:text-cyan-400'}`}>{importResult ? <CheckIcon className="h-5 w-5" /> : <UploadIcon className="h-5 w-5" />}</div>
							<div>
								<DialogTitle>{importResult ? 'Plan imported' : 'Import Plan'}</DialogTitle>
								<DialogDescription>{importResult ? `Restored for ${importResult.semesterLabel}` : 'Restore from a JSON backup'}</DialogDescription>
							</div>
						</div>
						<DialogClose className="p-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-500 hover:text-slate-800 dark:bg-slate-800 dark:text-slate-400 dark:hover:text-white dark:hover:bg-slate-700 transition-colors cursor-pointer" aria-label="Close">
							<CloseIcon className="w-4 h-4" />
						</DialogClose>
					</DialogHeader>

					<div className="px-5 sm:px-6 py-3 space-y-3 text-xs sm:text-sm text-slate-600 dark:text-slate-300">
						{importResult ? (
							<div className="rounded-xl bg-emerald-500/10 dark:bg-emerald-500/15 p-3.5 text-emerald-800 dark:text-emerald-300 leading-relaxed">
								Loaded your saved courses, faculties, stars, priorities, and filters for <span className="font-semibold">{importResult.semesterLabel}</span>.
							</div>
						) : (
							<div className="rounded-xl bg-slate-100 dark:bg-slate-800/60 p-3.5 space-y-1.5 leading-relaxed">
								<p>
									Restores starred sections, priorities, saved filters, and column layout from an exported <code className="text-xs font-mono px-1 py-0.5 rounded bg-slate-200/80 dark:bg-slate-700/80">.json</code> file.
								</p>
								<p className="text-xs text-slate-500 dark:text-slate-400">
									Automatically assigns to the semester tagged in the file (files without semester info default to <span className="font-medium text-slate-700 dark:text-slate-200">Fall 2026</span>).
								</p>
							</div>
						)}

						{importError && <div className="rounded-xl bg-red-500/10 dark:bg-red-500/15 p-3 text-xs text-red-700 dark:text-red-300">{importError}</div>}
					</div>

					<DialogFooter>
						{importResult ? (
							<DialogClose className="px-4 py-2 rounded-lg text-xs sm:text-sm font-semibold bg-cyan-600 hover:bg-cyan-700 text-white shadow-sm transition-all cursor-pointer">Done</DialogClose>
						) : (
							<>
								<DialogClose className="px-4 py-2 rounded-lg text-xs sm:text-sm font-medium bg-slate-100 hover:bg-slate-200 text-slate-700 hover:text-slate-900 dark:bg-slate-800 dark:hover:bg-slate-700 dark:text-slate-300 dark:hover:text-white transition-all cursor-pointer">Cancel</DialogClose>
								<button type="button" onClick={handleChooseFile} className="px-4 py-2 rounded-lg text-xs sm:text-sm font-semibold bg-cyan-600 hover:bg-cyan-700 text-white shadow-sm transition-all active:scale-95 cursor-pointer">
									Choose JSON File
								</button>
							</>
						)}
					</DialogFooter>
				</DialogContent>
			</Dialog>
		</>
	);
}

