import Link from 'next/link';
import type { Metadata } from 'next';
import Hills from '@/components/brand/hills';
import Icon from '@/components/ui/icons';
import { Emblem } from '@/components/brand/logo';
import { BRAND } from '@/lib/brand';

export const metadata: Metadata = {
  title: 'Staff sign-in',
  robots: { index: false, follow: false },
};

const DOORS = [
  { href: '/driver/login', icon: 'van', title: 'Drivers', body: 'Your driver page.' },
  { href: '/admin/login', icon: 'shield', title: 'Office', body: 'Check and approve new students.' },
] as const;

/** One link in the public footer leads here, so riders don't see staff doors. */
export default function StaffPage() {
  return (
    <main className="ee-paper ee-sky relative isolate flex min-h-dvh items-center justify-center overflow-hidden px-5 pb-32 sm:pb-44 pt-16">
      <Hills wide bus={62} className="-z-10" />
      <section className="w-full max-w-md">
        <Link href="/" className="inline-flex items-center gap-2.5 rounded-full">
          <Emblem width={40} />
          <span className="text-[15px] font-bold">{BRAND.name}</span>
        </Link>
        <h1 className="ee-display mt-8 text-[2rem]">Staff sign-in</h1>
        <ul className="mt-6 space-y-3">
          {DOORS.map((door) => (
            <li key={door.href}>
              <Link
                prefetch={false}
                href={door.href}
                className="group flex min-h-20 items-center gap-4 rounded-2xl border border-[var(--p-line)] bg-[var(--p-card)] px-4 transition-colors hover:border-[var(--p-line-strong)]"
              >
                <span className="grid h-11 w-11 shrink-0 place-items-center rounded-xl bg-[var(--p-sun-soft)] text-yellow-300">
                  <Icon name={door.icon} size={22} />
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block font-semibold">{door.title}</span>
                  <span className="block text-sm text-zinc-400">{door.body}</span>
                </span>
                <Icon name="arrow-right" size={18} className="shrink-0 text-zinc-500 transition group-hover:translate-x-0.5 group-hover:text-white" />
              </Link>
            </li>
          ))}
        </ul>
        <p className="mt-8 text-sm text-zinc-400">
          Riding with us?{' '}
          <Link prefetch={false} href="/auth/login" className="-my-3 inline-block py-3 font-semibold text-sky-200 underline-offset-4 hover:underline">
            Rider log in
          </Link>
        </p>
      </section>
    </main>
  );
}
