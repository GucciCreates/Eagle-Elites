'use client';

import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import Hills from '@/components/brand/hills';
import { Emblem } from '@/components/brand/logo';
import BrandLoader from '@/components/ui/brand-loader';
import Icon from '@/components/ui/icons';
import { CONTACTS } from '@/lib/brand';
import { createClient } from '@/lib/supabase/client';

/** Holds the driver's place until the new driver app is built here. */
export default function DriverPage() {
  const router = useRouter();
  const [supabase] = useState(() => createClient());
  const [name, setName] = useState<string | null>(null);

  useEffect(() => {
    let off = false;
    void (async () => {
      const { data: { session } } = await supabase.auth.getSession();
      if (!session) return router.replace('/driver/login');
      const { data, error } = await supabase.from('drivers').select('full_name').eq('id', session.user.id).eq('active', true).maybeSingle();
      if (off) return;
      // A bad connection still shows the page: there is nothing private on it.
      if (error) return setName('');
      if (data) return setName(data.full_name as string);
      await supabase.auth.signOut();
      router.replace('/driver/login');
    })();
    return () => {
      off = true;
    };
  }, [router, supabase]);

  const logout = async () => {
    await supabase.auth.signOut();
    router.push('/driver/login');
  };

  if (name === null) return <BrandLoader label="Loading your page" detail="Just a moment" />;
  const office = CONTACTS[0];
  return (
    <main className="ee-paper ee-sky relative isolate flex min-h-dvh items-center justify-center overflow-hidden px-5 pb-32 pt-16 sm:pb-44">
      <Hills wide bus={62} className="-z-10" />
      <section className="w-full max-w-md rounded-2xl border border-[var(--p-line)] bg-[var(--p-card)] p-7 text-center shadow-[var(--e-3)] sm:p-9">
        <span className="mx-auto block w-fit"><Emblem width={64} /></span>
        <h1 className="mt-4 text-[1.6rem] font-bold leading-tight tracking-[-0.03em]">{name ? `Salaam, ${name.split(' ')[0]}` : 'Driver page'}</h1>
        <p className="mt-2 text-[16px] leading-6 text-[var(--p-mute)]">Your trips will show here soon. For now, ask the office.</p>
        <a href={`tel:+${office.e164}`} className="ee-btn ee-btn-primary mt-6 w-full"><Icon name="phone" size={19} /> Call the office</a>
        <button type="button" onClick={() => void logout()} className="ee-btn ee-btn-secondary mt-3 w-full"><Icon name="logout" size={18} /> Log out</button>
      </section>
    </main>
  );
}
