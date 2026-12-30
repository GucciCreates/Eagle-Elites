'use client';

import { useEffect, useRef, useState } from 'react';
import { GhostButton, Notice, PrimaryButton, Sheet } from '@/components/onboarding/photo-ui';

/** Passport aspect ratio: 35mm × 45mm (7:9). */
const FRAME_W = 210;
const FRAME_H = 270;
const OUTPUT_W = 420;
const OUTPUT_H = 540;

/**
 * Lets a student frame their photo to a 35×45 passport shape before upload.
 * Drag (or arrow keys) to move, slider to zoom; outputs a clean 420×540 JPEG.
 */
export default function PassportCropper({
  file,
  onConfirm,
  onCancel,
}: {
  file: File;
  onConfirm: (cropped: File) => void;
  onCancel: () => void;
}) {
  const [url, setUrl] = useState<string | null>(null);
  const [natural, setNatural] = useState<{ w: number; h: number } | null>(null);
  const [zoom, setZoom] = useState(1);
  const [offset, setOffset] = useState({ x: 0, y: 0 });
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const imgRef = useRef<HTMLImageElement | null>(null);
  const dragRef = useRef<{ pointerId: number; startX: number; startY: number; baseX: number; baseY: number } | null>(null);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- reset cropper state when a new file is chosen
    setNatural(null);
    setZoom(1);
    setOffset({ x: 0, y: 0 });
    setError(null);
    setSaving(false);

    if (file.type === 'image/svg+xml') {
      setUrl(null);
      setError('SVG files are not supported. Please pick a JPG or PNG photo.');
      return;
    }
    const objectUrl = URL.createObjectURL(file);
    setUrl(objectUrl);
    return () => URL.revokeObjectURL(objectUrl);
  }, [file]);

  const baseScale = natural ? Math.max(FRAME_W / natural.w, FRAME_H / natural.h) : 1;
  const scale = baseScale * zoom;
  const drawW = (natural?.w ?? FRAME_W) * scale;
  const drawH = (natural?.h ?? FRAME_H) * scale;

  const clamp = (x: number, y: number, currentZoom = zoom) => {
    if (!natural) return { x: 0, y: 0 };
    const s = Math.max(FRAME_W / natural.w, FRAME_H / natural.h) * currentZoom;
    const maxX = Math.max(0, (natural.w * s - FRAME_W) / 2);
    const maxY = Math.max(0, (natural.h * s - FRAME_H) / 2);
    return {
      x: Math.max(-maxX, Math.min(maxX, x)),
      y: Math.max(-maxY, Math.min(maxY, y)),
    };
  };

  const handleZoom = (next: number) => {
    const clamped = Math.max(1, Math.min(3, next));
    setZoom(clamped);
    setOffset((prev) => clamp(prev.x, prev.y, clamped));
  };

  const handleConfirm = async () => {
    const img = imgRef.current;
    if (!img || !natural || saving) return;
    setSaving(true);
    setError(null);
    try {
      const canvas = document.createElement('canvas');
      canvas.width = OUTPUT_W;
      canvas.height = OUTPUT_H;
      const ctx = canvas.getContext('2d');
      if (!ctx) throw new Error('Canvas unavailable');

      ctx.fillStyle = '#ffffff';
      ctx.fillRect(0, 0, OUTPUT_W, OUTPUT_H);

      const ratio = OUTPUT_W / FRAME_W;
      const w = drawW * ratio;
      const h = drawH * ratio;
      const dx = (OUTPUT_W - w) / 2 + offset.x * ratio;
      const dy = (OUTPUT_H - h) / 2 + offset.y * ratio;
      ctx.drawImage(img, dx, dy, w, h);

      const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/jpeg', 0.86));
      if (!blob) throw new Error('Could not crop photo');
      onConfirm(new File([blob], 'passport-photo.jpg', { type: 'image/jpeg' }));
    } catch {
      setSaving(false);
      setError('Could not process this image. Please try another JPG or PNG photo.');
    }
  };

  const endDrag = (pointerId: number) => {
    if (dragRef.current?.pointerId === pointerId) dragRef.current = null;
  };

  return (
    <Sheet title="Passport photo" onClose={onCancel}>
      <div className="mt-2 flex flex-col items-center">
        <div
          tabIndex={0}
          role="application"
          aria-label="Passport photo crop frame. Drag or use arrow keys to position your photo."
          onKeyDown={(event) => {
            const step = 8;
            if (event.key === 'ArrowLeft') {
              event.preventDefault();
              setOffset((prev) => clamp(prev.x - step, prev.y));
            } else if (event.key === 'ArrowRight') {
              event.preventDefault();
              setOffset((prev) => clamp(prev.x + step, prev.y));
            } else if (event.key === 'ArrowUp') {
              event.preventDefault();
              setOffset((prev) => clamp(prev.x, prev.y - step));
            } else if (event.key === 'ArrowDown') {
              event.preventDefault();
              setOffset((prev) => clamp(prev.x, prev.y + step));
            }
          }}
          onPointerDown={(event) => {
            // Ignore secondary fingers so pinch gestures never teleport the photo.
            if (dragRef.current) return;
            event.currentTarget.setPointerCapture(event.pointerId);
            dragRef.current = {
              pointerId: event.pointerId,
              startX: event.clientX,
              startY: event.clientY,
              baseX: offset.x,
              baseY: offset.y,
            };
          }}
          onPointerMove={(event) => {
            if (!dragRef.current || dragRef.current.pointerId !== event.pointerId) return;
            const dx = event.clientX - dragRef.current.startX;
            const dy = event.clientY - dragRef.current.startY;
            setOffset(clamp(dragRef.current.baseX + dx, dragRef.current.baseY + dy));
          }}
          onPointerUp={(event) => endDrag(event.pointerId)}
          onPointerCancel={(event) => endDrag(event.pointerId)}
          style={{ width: FRAME_W, height: FRAME_H }}
          className="relative cursor-grab touch-none select-none overflow-hidden rounded-2xl border border-[var(--p-line-strong)] bg-zinc-950 focus:outline-none focus:ring-2 focus:ring-[var(--st-gold)] active:cursor-grabbing"
        >
          {url && (
            // eslint-disable-next-line @next/next/no-img-element -- local object URL for canvas crop
            <img
              ref={imgRef}
              src={url}
              alt="Passport photo preview"
              draggable={false}
              onLoad={(event) => {
                const { naturalWidth, naturalHeight } = event.currentTarget;
                if (naturalWidth && naturalHeight) {
                  setNatural({ w: naturalWidth, h: naturalHeight });
                  setZoom(1);
                  setOffset({ x: 0, y: 0 });
                  setError(null);
                }
              }}
              onError={() => {
                setNatural(null);
                setError('Could not open this image. Try a JPG or PNG photo (HEIC is not supported on all browsers).');
              }}
              style={{
                width: drawW,
                height: drawH,
                transform: `translate(${(FRAME_W - drawW) / 2 + offset.x}px, ${(FRAME_H - drawH) / 2 + offset.y}px)`,
              }}
              className="pointer-events-none max-w-none"
            />
          )}
          {/* Subtle head-and-shoulders guide */}
          <svg aria-hidden="true" viewBox="0 0 210 270" className="pointer-events-none absolute inset-0 h-full w-full">
            <ellipse cx="105" cy="108" rx="52" ry="66" fill="none" stroke="rgba(255,255,255,0.45)" strokeWidth="1.5" strokeDasharray="5 4" />
            <path d="M 30 270 C 42 212 72 194 105 194 C 138 194 168 212 180 270" fill="none" stroke="rgba(255,255,255,0.35)" strokeWidth="1.5" strokeDasharray="5 4" />
          </svg>
        </div>

        <label className="mt-5 flex w-full max-w-[240px] items-center gap-2.5 text-xs text-[var(--st-muted)]">
          <span aria-hidden="true">−</span>
          <input
            type="range"
            min={1}
            max={3}
            step={0.05}
            value={zoom}
            onChange={(event) => handleZoom(Number(event.target.value))}
            aria-label="Zoom photo"
            className="w-full accent-[var(--st-gold)]"
          />
          <span aria-hidden="true">+</span>
        </label>
        <p className="mt-2.5 text-center text-[13px] text-[var(--st-muted)]">
          Drag to position · Slide to zoom · Plain background
        </p>
        {error && (
          <div className="mt-3 w-full">
            <Notice tone="error">{error}</Notice>
          </div>
        )}
      </div>

      <div className="mt-5 grid gap-2.5">
        <PrimaryButton busy={saving} disabled={!natural || saving} onClick={() => void handleConfirm()}>
          Use photo
        </PrimaryButton>
        <GhostButton onClick={onCancel}>Cancel</GhostButton>
      </div>
    </Sheet>
  );
}
