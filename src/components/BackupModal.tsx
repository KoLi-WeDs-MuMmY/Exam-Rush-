import React, { useRef, useState } from 'react';
import { Download, RotateCcw, Upload, X } from 'lucide-react';
import { useStudyStore } from '../store/useStudyStore';

interface BackupModalProps {
  isOpen: boolean;
  onClose: () => void;
}

export const BackupModal: React.FC<BackupModalProps> = ({ isOpen, onClose }) => {
  const { exportBackupJson, importBackupJson, resetAllData } = useStudyStore();
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [confirmReset, setConfirmReset] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);

  if (!isOpen) return null;

  const handleDownload = () => {
    const json = exportBackupJson();
    const blob = new Blob([json], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `class10-command-backup-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
    setErrorMessage(null);
    setStatusMessage('Backup JSON downloaded successfully.');
  };

  const handleFileImport = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      const content = String(reader.result ?? '');
      const result = importBackupJson(content);
      if (result.ok) {
        setErrorMessage(null);
        setStatusMessage('Progress restored from JSON backup.');
      } else {
        setStatusMessage(null);
        setErrorMessage(result.error ?? 'Import failed.');
      }
    };
    reader.readAsText(file);
    e.target.value = '';
  };

  const handleConfirmReset = () => {
    resetAllData();
    setConfirmReset(false);
    setErrorMessage(null);
    setStatusMessage('Reset complete: returned to Dec 13, 2026 baseline (0% mastery).');
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="backup-modal-title"
      className="fixed inset-0 z-50 flex items-end justify-center bg-black/75 p-0 backdrop-blur-sm sm:items-center sm:p-4"
    >
      <div className="glass-surface w-full max-w-md rounded-b-none p-6 sm:rounded-2xl">
        <div className="flex items-start justify-between gap-4 border-b border-[#1E1C19]/12 pb-4 dark:border-[#DCD3C4]/14">
          <div>
            <h2
              id="backup-modal-title"
              className="font-display text-lg font-bold text-[#181715] dark:text-[#F5F1EA]"
            >
              Backup & Restore Progress
            </h2>
            <p className="mt-1 text-xs text-[#6B6254] dark:text-[#9D9384]">
              Export a JSON snapshot or restore from a saved file at any time.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close backup modal"
            className="flex min-h-[44px] min-w-[44px] items-center justify-center rounded-xl text-[#6B6254] hover:bg-[#1E1C19]/5 hover:text-[#181715] dark:text-[#BFB4A0] dark:hover:bg-[#DCD3C4]/10 dark:hover:text-white cursor-pointer shrink-0"
          >
            <X className="h-5 w-5" aria-hidden="true" />
          </button>
        </div>

        <div className="mt-5 space-y-3">
          <button
            type="button"
            onClick={handleDownload}
            className="stone-btn-primary min-h-[46px] w-full cursor-pointer"
          >
            <Download className="h-4 w-4" aria-hidden="true" />
            <span>Export Full Progress (.json)</span>
          </button>

          <input
            ref={fileInputRef}
            type="file"
            accept="application/json,.json"
            onChange={handleFileImport}
            className="hidden"
          />
          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            className="stone-btn-ghost min-h-[46px] w-full cursor-pointer"
          >
            <Upload className="h-4 w-4" aria-hidden="true" />
            <span>Import Backup (.json)</span>
          </button>

          <div className="border-t border-[#1E1C19]/12 pt-4 dark:border-[#DCD3C4]/14">
            {!confirmReset ? (
              <button
                type="button"
                onClick={() => setConfirmReset(true)}
                className="stone-btn-ghost min-h-[44px] w-full cursor-pointer"
              >
                <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Reset to Dec 13 Baseline</span>
              </button>
            ) : (
              <div className="glass-surface-subtle space-y-2.5 p-3.5">
                <p className="text-xs text-[#4B453B] dark:text-[#CEC5B6]">
                  Confirm reset? This clears checked stages, drafts, and custom mock logs locally (and in cloud sync if signed in).
                </p>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={handleConfirmReset}
                    className="stone-btn-primary min-h-[44px] flex-1 cursor-pointer"
                  >
                    Yes, Reset
                  </button>
                  <button
                    type="button"
                    onClick={() => setConfirmReset(false)}
                    className="stone-btn-ghost min-h-[44px] flex-1 cursor-pointer"
                  >
                    Cancel
                  </button>
                </div>
              </div>
            )}
          </div>

          {statusMessage && (
            <p className="text-xs font-medium text-[#181715] dark:text-[#DCD3C4]">
              {statusMessage}
            </p>
          )}
          {errorMessage && (
            <p className="text-xs font-medium text-[#8C3B3B] dark:text-[#E0A3A3]">
              {errorMessage}
            </p>
          )}
        </div>
      </div>
    </div>
  );
};
