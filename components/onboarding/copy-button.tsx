'use client';

import { useState } from 'react';

export default function CopyButton({ value, label, round = false }: { value: string; label: string; round?: boolean }) {
  const [copied, setCopied] = useState(false);
  return (
    <button
      type="button"
      onClick={async () => {
        try {
          await navigator.clipboard.writeText(value.replace(/\s+/g, value.startsWith('PK') ? '' : ' '));
          setCopied(true);
          setTimeout(() => setCopied(false), 1800);
        } catch {
          /* clipboard blocked */
        }
      }}
      aria-label={copied ? `${label} copied` : `Copy ${label}`}
      className={`min-h-10 min-w-[4.75rem] flex-none border ${round ? 'rounded-full' : 'rounded-lg'} px-3 text-[14px] font-medium transition ${copied ? 'border-emerald-400/50 bg-emerald-500/15 text-emerald-200' : 'border-zinc-700 bg-zinc-800 text-zinc-100 hover:border-yellow-400/60'}`}
    >
      {copied ? '✓ Copied' : 'Copy'}
    </button>
  );
}
