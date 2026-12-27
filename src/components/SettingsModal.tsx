import React, { useEffect, useId, useRef, useState } from 'react';
import { ShieldCheck, Trash2, X } from 'lucide-react';
import { GEMINI_MODEL_OPTIONS, type GeminiModelId } from '../bio/optimizer';

interface SettingsModalProps {
  open: boolean;
  apiKey: string;
  selectedModel: GeminiModelId;
  onSave: (key: string, model: GeminiModelId) => void;
  onClose: () => void;
}

export const SettingsModal: React.FC<SettingsModalProps> = ({
  open,
  apiKey,
  selectedModel,
  onSave,
  onClose,
}) => {
  const dialogRef = useRef<HTMLDialogElement | null>(null);
  const titleId = useId();
  const inputId = useId();
  const [draftKey, setDraftKey] = useState(apiKey);
  const [draftModel, setDraftModel] = useState<GeminiModelId>(selectedModel);

  useEffect(() => {
    setDraftKey(apiKey);
    setDraftModel(selectedModel);
  }, [apiKey, selectedModel, open]);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;

    if (open && !dialog.open) {
      dialog.showModal();
    } else if (!open && dialog.open) {
      dialog.close();
    }
  }, [open]);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;

    const handleClose = () => {
      dialog.returnValue = '';
      onClose();
    };

    dialog.addEventListener('close', handleClose);

    const supportsClosedBy =
      typeof HTMLDialogElement !== 'undefined' && 'closedBy' in HTMLDialogElement.prototype;

    if (!supportsClosedBy) {
      let pressedOutside = false;
      const isOutside = (e: PointerEvent) => {
        const r = dialog.getBoundingClientRect();
        return (
          e.clientX < r.left ||
          e.clientX > r.right ||
          e.clientY < r.top ||
          e.clientY > r.bottom
        );
      };
      const onPointerDown = (e: PointerEvent) => {
        pressedOutside = isOutside(e);
      };
      const onPointerUp = (e: PointerEvent) => {
        if (pressedOutside && isOutside(e)) {
          dialog.close();
        }
        pressedOutside = false;
      };
      dialog.addEventListener('pointerdown', onPointerDown);
      dialog.addEventListener('pointerup', onPointerUp);
      return () => {
        dialog.removeEventListener('close', handleClose);
        dialog.removeEventListener('pointerdown', onPointerDown);
        dialog.removeEventListener('pointerup', onPointerUp);
      };
    }

    return () => {
      dialog.removeEventListener('close', handleClose);
    };
  }, [onClose]);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    onSave(draftKey.trim(), draftModel);
    dialogRef.current?.close();
  };

  const handleClear = () => {
    setDraftKey('');
    onSave('', draftModel);
    dialogRef.current?.close();
  };

  return (
    <dialog
      ref={dialogRef}
      aria-labelledby={titleId}
      className="bio-dialog"
      {...({ closedby: 'any' } as Record<string, string>)}
    >
      <div className="flex items-center justify-between border-b border-[#E2E8F0] px-5 py-3.5">
        <h1 id={titleId} className="text-sm font-semibold text-[#0F172A]">
          Optimizer Engine Settings
        </h1>
        <button
          type="button"
          onClick={() => dialogRef.current?.close()}
          aria-label="Close settings dialog"
          className="rounded-sm p-1 text-[#475569] transition hover:bg-[#F5F5F2] hover:text-[#0F172A]"
        >
          <X className="h-4 w-4" aria-hidden="true" />
        </button>
      </div>

      <form onSubmit={handleSubmit} className="space-y-4 p-5">
        <div className="space-y-1.5">
          <label htmlFor={inputId} className="block text-xs font-semibold text-[#0F172A]">
            Optional Google Gemini API Key
          </label>
          <input
            id={inputId}
            type="password"
            autoFocus
            autoComplete="off"
            spellCheck={false}
            value={draftKey}
            onChange={(e) => setDraftKey(e.target.value)}
            placeholder="AIzaSy... (optional — bypass demo rate limits)"
            className="w-full rounded-md border border-[#D4D4CE] bg-white px-3 py-2 font-mono text-xs text-[#0F172A] placeholder-[#9CA3AF] focus:border-[#0F4C81] focus:outline-none focus:ring-1 focus:ring-[#0F4C81]"
          />
          <p className="text-[11px] leading-relaxed text-[#475569]">
            Hosted demo AI is enabled automatically. Optionally paste your own Gemini API key to
            bypass demo rate limits.
          </p>
        </div>

        <fieldset className="space-y-2">
          <legend className="text-xs font-semibold text-[#0F172A]">
            Live Gemini Model (REST API)
          </legend>
          <div className="grid grid-cols-1 gap-2">
            {GEMINI_MODEL_OPTIONS.map((opt) => {
              const checked = draftModel === opt.id;
              return (
                <label
                  key={opt.id}
                  className={`flex cursor-pointer items-start gap-2.5 rounded-md border p-2.5 transition ${
                    checked
                      ? 'border-[#0F4C81] bg-[#F0F6FB]'
                      : 'border-[#E2E8F0] bg-[#F8FAFC] hover:border-[#D4D4CE]'
                  }`}
                >
                  <input
                    type="radio"
                    name="gemini-model"
                    value={opt.id}
                    checked={checked}
                    onChange={() => setDraftModel(opt.id)}
                    className="mt-0.5 accent-[#0F4C81]"
                  />
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-mono text-xs font-semibold text-[#0F172A]">
                        {opt.label}
                      </span>
                      <span
                        className={`rounded-sm border px-1.5 py-0.5 font-mono text-[9.5px] font-semibold ${
                          opt.tag.includes('Default')
                            ? 'border-[#0F4C81]/30 bg-white text-[#0F4C81]'
                            : 'border-[#E2E8F0] bg-white text-[#475569]'
                        }`}
                      >
                        {opt.tag}
                      </span>
                    </div>
                    <p className="mt-0.5 text-[10.5px] text-[#475569]">{opt.description}</p>
                  </div>
                </label>
              );
            })}
          </div>
        </fieldset>

        <div className="flex items-start gap-2 rounded-md border border-[#E2E8F0] bg-[#F8FAFC] p-3 text-[11px] text-[#475569]">
          <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-[#0F4C81]" aria-hidden="true" />
          <span>
            Custom keys stay strictly in browser{' '}
            <code className="font-mono text-[#0F172A]">localStorage</code> and call{' '}
            <code className="font-mono text-[#0F172A]">generativelanguage.googleapis.com</code>{' '}
            directly. Without a key, requests use our hosted{' '}
            <code className="font-mono text-[#0F172A]">/api/optimize</code> proxy with automatic
            offline SantaLucia fallback.
          </span>
        </div>

        <div className="flex items-center justify-between gap-2 border-t border-[#E2E8F0] pt-3">
          {apiKey ? (
            <button
              type="button"
              onClick={handleClear}
              className="inline-flex items-center gap-1.5 rounded-md border border-[#FECDD3] bg-[#FFF1F2] px-3 py-1.5 text-xs font-medium text-[#BE123C] transition hover:bg-[#FFE4E6]"
            >
              <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
              Remove Key
            </button>
          ) : (
            <span className="font-mono text-[10px] text-[#6B7280]">
              Mode: Hosted Demo AI (auto fallback)
            </span>
          )}

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => dialogRef.current?.close()}
              className="rounded-md border border-[#D4D4CE] bg-white px-3 py-1.5 text-xs font-medium text-[#475569] transition hover:bg-[#F5F5F2] hover:text-[#0F172A]"
            >
              Cancel
            </button>
            <button
              type="submit"
              className="rounded-md bg-[#0F4C81] px-3.5 py-1.5 text-xs font-semibold text-white transition hover:bg-[#0B3A63]"
            >
              Save Settings
            </button>
          </div>
        </div>
      </form>
    </dialog>
  );
};
