'use client';

import { useEffect, useMemo, useRef, useState, type DragEvent } from 'react';
import Icon from '@/components/ui/icons';
import { compressImage, validateUpload } from '@/lib/upload/compress';

type Props = {
  label: string;
  hint?: string;
  file: File | null;
  onChange: (file: File | null) => void;
  onError: (message: string) => void;
  existingLabel?: string | null;
};

/** Drop zone, camera or file/PDF picker, with preview, replace and compression. */
export default function FilePicker({
  label,
  hint,
  file,
  onChange,
  onError,
  existingLabel,
}: Props) {
  const cameraRef = useRef<HTMLInputElement>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [dragging, setDragging] = useState(false);

  const preview = useMemo(
    () =>
      file && file.type.startsWith('image/') ? URL.createObjectURL(file) : null,
    [file],
  );
  useEffect(
    () => () => {
      if (preview) URL.revokeObjectURL(preview);
    },
    [preview],
  );

  const handle = async (picked: File | undefined) => {
    if (!picked || busy) return;
    const problem = validateUpload(picked);
    if (problem) {
      onError(problem);
      return;
    }
    setBusy(true);
    const compressed = await compressImage(picked);
    setBusy(false);
    if (compressed.size > 5 * 1024 * 1024) {
      onError(
        'The file is still over 5 MB. Try a screenshot instead of a photo.',
      );
      return;
    }
    onError('');
    onChange(compressed);
  };

  const fromInput = (input: HTMLInputElement) => {
    const picked = input.files?.[0];
    input.value = '';
    void handle(picked);
  };

  const drop = {
    onDragOver: (event: DragEvent) => {
      event.preventDefault();
      setDragging(true);
    },
    onDragLeave: () => setDragging(false),
    onDrop: (event: DragEvent) => {
      event.preventDefault();
      setDragging(false);
      void handle(event.dataTransfer.files[0]);
    },
  };

  const small = 'min-h-10 rounded-lg border border-zinc-700 bg-zinc-800 px-3.5 text-[14px] font-medium text-zinc-100 transition hover:border-yellow-400/60';
  const zone = `rounded-2xl border-2 border-dashed p-4 transition ${dragging ? 'border-yellow-300 bg-yellow-400/15' : 'border-yellow-400/45 bg-yellow-400/[0.06]'}`;

  return (
    <div>
      <p className="mb-2 text-sm font-medium text-zinc-200">{label}</p>
      <input ref={cameraRef} type="file" accept="image/*" capture="environment" className="hidden" onChange={(e) => fromInput(e.currentTarget)} />
      <input ref={fileRef} type="file" accept="image/*,application/pdf" aria-label={label} className="hidden" onChange={(e) => fromInput(e.currentTarget)} />

      {file ? (
        <div className={`${zone} flex items-center gap-4`} {...drop}>
          {preview ? (
            // eslint-disable-next-line @next/next/no-img-element -- local blob preview
            <img src={preview} alt="Selected file preview" className="h-24 w-20 shrink-0 rounded-lg bg-white object-cover object-top" />
          ) : (
            <span className="grid h-24 w-20 shrink-0 place-items-center rounded-lg bg-zinc-800 text-zinc-300"><Icon name="receipt" size={30} /></span>
          )}
          <div className="min-w-0 flex-1">
            <p className="flex min-w-0 text-[15px] text-white">
              <span className="truncate">{file.name}</span>
              <span className="shrink-0 whitespace-pre text-zinc-400"> · {Math.max(1, Math.round(file.size / 1024))} KB</span>
            </p>
            <p role="status" className="mt-1.5 flex w-fit items-center gap-1 rounded-full bg-emerald-500/15 px-2.5 py-0.5 text-[13.5px] font-medium text-emerald-300">
              <Icon name="check" size={14} strokeWidth={2.2} /> {busy ? 'Preparing…' : 'Ready'}
            </p>
            <div className="mt-2.5 flex gap-2">
              <button type="button" onClick={() => fileRef.current?.click()} className={small}>Replace</button>
              <button type="button" onClick={() => onChange(null)} aria-label="Remove file" className={`${small} grid w-10 place-items-center !px-0`}>
                <svg aria-hidden="true" viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
                  <path d="M4 7h16M10 11v6m4-6v6M6 7l1 12a2 2 0 0 0 2 2h6a2 2 0 0 0 2-2l1-12M9 7V4h6v3" />
                </svg>
              </button>
            </div>
          </div>
        </div>
      ) : (
        <div className={`${zone} text-center`} {...drop}>
          <p className="text-[15px] text-zinc-200">
            {busy ? (
              'Preparing your file…'
            ) : (
              <>
                <span className="max-sm:hidden">Drop your file here, or choose it.</span>
                <span className="sm:hidden">Add a screenshot, photo or PDF.</span>
              </>
            )}
          </p>
          {existingLabel && <p className="mt-1 text-[13.5px] text-zinc-400">Current file: {existingLabel}. Choose a new one to replace it.</p>}
          <div className="mt-3 flex justify-center gap-2">
            <button type="button" disabled={busy} onClick={() => cameraRef.current?.click()} className={`${small} sm:hidden`}>Take photo</button>
            <button type="button" disabled={busy} onClick={() => fileRef.current?.click()} className={small}>Choose file</button>
          </div>
        </div>
      )}
      {hint && <p className="mt-2 text-[13px] leading-5 text-zinc-400">{hint}</p>}
    </div>
  );
}
