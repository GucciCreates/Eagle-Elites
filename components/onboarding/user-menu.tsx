'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useRef, useState } from 'react';
import Icon from '@/components/ui/icons';
import { WHATSAPP_GENERAL } from '@/lib/brand';
import { createClient } from '@/lib/supabase/client';

function initials(name: string) {
  const words = name.trim().split(/\s+/).filter(Boolean);
  return ((words[0]?.[0] ?? '') + (words.length > 1 ? words[words.length - 1][0] : '')).toUpperCase();
}

/** Who is signed in, with a way out. */
export default function UserMenu({ name }: { name: string }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  const button = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!open) return;
    const onPointer = (event: PointerEvent) => {
      if (!box.current?.contains(event.target as Node)) setOpen(false);
    };
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return;
      setOpen(false);
      button.current?.focus();
    };
    document.addEventListener('pointerdown', onPointer);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('pointerdown', onPointer);
      document.removeEventListener('keydown', onKey);
    };
  }, [open]);

  const logout = async () => {
    await createClient().auth.signOut();
    router.push('/');
  };

  const item = 'flex min-h-11 w-full items-center gap-3 rounded-lg px-3 text-left text-[15px] text-zinc-200 transition hover:bg-white/5';
  return (
    <div ref={box} className="relative">
      <button
        ref={button}
        type="button"
        aria-expanded={open}
        aria-label={`Account menu for ${name}`}
        onClick={() => setOpen((value) => !value)}
        className="flex min-h-11 items-center gap-2.5 rounded-full border border-white/12 bg-white/[0.03] p-1.5 text-[14.5px] font-medium text-zinc-100 transition hover:border-white/25 sm:pr-3"
      >
        <span aria-hidden="true" className="grid h-8 w-8 place-items-center rounded-full bg-[var(--p-river-soft)] text-[12.5px] font-bold text-sky-200">{initials(name)}</span>
        <span className="max-w-40 truncate max-sm:hidden">{name}</span>
        <span aria-hidden="true" className={`mb-0.5 h-1.5 w-1.5 rotate-45 border-b-2 border-r-2 border-zinc-400 max-sm:hidden ${open ? 'translate-y-0.5 rotate-[225deg]' : ''}`} />
      </button>
      {open && (
        <div className="ee-pop absolute right-0 top-full z-20 mt-2 w-60 rounded-2xl border border-[var(--p-line)] bg-[var(--p-card)] p-1.5 shadow-[0_18px_40px_rgba(16,20,24,0.16)]">
          <p className="truncate px-3 pb-1 pt-2 text-[13px] text-zinc-400 sm:hidden">{name}</p>
          <Link href="/" className={item}><Icon name="home" size={18} /> Back to the website</Link>
          <a href={WHATSAPP_GENERAL} target="_blank" rel="noreferrer" className={item}><Icon name="whatsapp" size={18} /> Ask on WhatsApp</a>
          <button type="button" onClick={() => void logout()} className={item}><Icon name="logout" size={18} /> Log out</button>
        </div>
      )}
    </div>
  );
}
