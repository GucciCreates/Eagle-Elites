import type { Metadata } from 'next';
import { cacheLife } from 'next/cache';
import type { ReactNode } from 'react';
import SiteFooter from '@/components/marketing/site-footer';
import SiteHeader from '@/components/marketing/site-header';
import { BRAND, CONTACTS, whatsappLink } from '@/lib/brand';
import { PRIVACY } from '@/lib/public/privacy';

export const metadata: Metadata = {
  title: 'Privacy policy',
  description: `What ${BRAND.name} keeps about you, who sees it, and how to have it deleted.`,
  alternates: { canonical: '/privacy' },
  ...(PRIVACY.draft && { robots: { index: false, follow: false } }),
};

const COLLECTED: [string, string][] = [
  ['Your name, email, phone number and gender', 'To open your account, reach you and plan the vans.'],
  ['Your university, department, stop and ride times', 'To give you a seat and pick you up.'],
  ['Your CNIC or B-Form: the number and photos of both sides', 'To know who is in our vans. Each CNIC can have one account.'],
  ['Your passport photo', 'So the driver knows it’s you.'],
  ['Your university card, if you add it', 'To check that you study there.'],
  ['Your parent’s or guardian’s name, phone number and photos of their CNIC', 'To reach them in an emergency and confirm who they are.'],
  ['Your fees: the amount, date, receipt photo, or who you gave cash to', 'To keep track of what is paid.'],
  ['Your rides, and messages from the office', 'To run the service and answer your questions.'],
];

const COMPANIES: [string, string][] = [
  ['Supabase', 'keeps our database, photos and logins.'],
  ['Vercel', 'runs our website. Like any website, it sees your internet address and browser.'],
  ['Google', 'sends our emails, and the app’s alerts if you turn them on. If you log in with Google, it gives us your name, email and profile picture.'],
  ['WhatsApp (Meta)', 'carries our WhatsApp messages with you.'],
];

/** Waiting for the owner: marked in yellow while the policy is a draft. */
const Open = ({ children }: { children: ReactNode }) => (PRIVACY.draft ? <mark className="whitespace-nowrap rounded bg-[#FFE28A] px-1 font-semibold text-[#101418]">{children}</mark> : <b>{children}</b>);

function Part({ id, title, children }: { id?: string; title: string; children: ReactNode }) {
  return (
    <section id={id} className="mt-10 scroll-mt-24 space-y-3">
      <h2 className="text-[1.35rem] font-bold tracking-tight text-[#101418]">{title}</h2>
      {children}
    </section>
  );
}

const listClass = 'list-disc space-y-1.5 pl-5 marker:text-[#F4B400]';
const linkClass = 'font-semibold text-[#1F6F99] underline decoration-[#2FA6DE]/60 underline-offset-4 hover:text-[#101418]';

/** The address both app stores ask for. #delete is the one for deleting an account. */
export default async function PrivacyPage() {
  'use cache';
  cacheLife('days');
  const deleteLink = whatsappLink('Hi Eagles Elite, please delete my account.');
  return (
    <div className="relative min-h-screen overflow-x-clip bg-[#FBFAF6] text-[#101418]">
      <SiteHeader />
      <main className="mx-auto max-w-2xl px-5 pb-20 pt-10 text-[16.5px] leading-7 text-[#3A434D] sm:px-8 sm:pt-14">
        {PRIVACY.draft && (
          <p role="note" className="mb-8 rounded-xl bg-[#FFF1C2] px-4 py-3 text-[15px] leading-6 text-[#5F4300]">
            <b>Draft.</b> The owner still has to agree to this page and decide the parts in yellow.
          </p>
        )}
        <h1 className="ee-display text-[2.3rem] !leading-[1.1] text-[#101418] sm:text-[2.9rem]">Privacy policy</h1>
        <p className="mt-3 text-[15px] text-[#56606B]">Last updated {PRIVACY.updated}</p>
        <p className="mt-6">
          This page is for everyone who rides with {BRAND.name}, and their parents or guardians. It covers our website and the {BRAND.name} app. “We” means {BRAND.legalName}.
        </p>
        <ul className={`mt-4 ${listClass}`}>
          <li>We collect what we need to run your rides, and nothing for adverts.</li>
          <li>We never sell your details.</li>
          <li>You can ask us to delete your account at any time.</li>
        </ul>

        <Part title="What we collect, and why">
          <p>You give us all of this yourself, on the sign-up form, in the app or by talking to the office.</p>
          <dl className="divide-y divide-[#E4E2DC] rounded-2xl border border-[#E4E2DC] bg-white px-4 sm:px-5">
            {COLLECTED.map(([what, why]) => (
              <div key={what} className="py-3.5">
                <dt className="font-semibold text-[#101418]">{what}</dt>
                <dd className="text-[15.5px] leading-6">{why}</dd>
              </div>
            ))}
          </dl>
          <p>We don’t follow your phone’s location. The app opens your camera or photos only when you add a picture.</p>
          <p>Please ask your parent or guardian before you add their details. If you’re under 18, read this page with them first.</p>
        </Part>

        <Part title="Who sees it">
          <ul className={listClass}>
            <li><b>The office</b> sees what you send us. Only office staff who check students can open CNIC photos.</li>
            <li><b>Drivers</b> see your name, passport photo, gender, stop, ride times and the last 4 digits of your CNIC, and your phone number on the day you ride. They don’t see your CNIC photos, your guardian’s details or your payments.</li>
            <li><b>Other students</b> don’t see your details.</li>
            <li><b>The police or a court</b>, only if the law says we must.</li>
          </ul>
          <p>These companies do work for us. They may use your details only for that work, and must protect them as well as we do. Their computers may be outside Pakistan.</p>
          <ul className={listClass}>
            {COMPANIES.map(([name, job]) => <li key={name}><b>{name}</b> {job}</li>)}
          </ul>
        </Part>

        <Part title="How we protect it">
          <p>Everything travels encrypted between your phone and us. Photos and receipts are in private storage that needs a login. We can’t see your password.</p>
        </Part>

        <Part title="What stays on your phone or computer">
          <ul className={listClass}>
            <li>Your login, so you don’t have to log in every time.</li>
            <li>In the app, your last saved rides, so you can see them without internet. Logging out removes them.</li>
            <li>If you turn on alerts, an address Google gives your phone. We keep it too, so alerts reach you. They stop when you log out.</li>
            <li>On the website, a sign-up form you haven’t finished, without your CNIC number.</li>
          </ul>
          <p>We don’t use advertising cookies. We count visits to the website with a random number that says nothing about you. When a page breaks, we get a report of what went wrong and keep it for about 30 days.</p>
        </Part>

        <Part title="How long we keep it">
          <ul className={listClass}>
            <li>While you ride with us, we keep your details.</li>
            <li>If you stop riding, we delete the CNIC photos after <Open>{PRIVACY.idPhotosKept}</Open>.</li>
            <li>You can <a href="#delete" className={linkClass}>delete your account</a> any time.</li>
          </ul>
        </Part>

        <Part id="delete" title="Delete your account">
          <p>Log in, in the app or on this website, tap your initials at the top and choose “Delete my account”. It is deleted at once. Files such as photos can take a day more.</p>
          <p>
            You can also send us <a href={deleteLink} target="_blank" rel="noopener noreferrer" className={linkClass}>a WhatsApp message</a> or <a href={`mailto:${BRAND.email}?subject=${encodeURIComponent('Delete my account')}`} className={linkClass}>an email</a> that says “Delete my account”. Use the phone number or email on your account, so we know it’s you. We do it within <Open>{PRIVACY.deletedWithin}</Open>.
          </p>
          <ul className={listClass}>
            <li><b>We delete</b> your login, name, phone number, CNIC number, all photos and receipts, your guardian’s details and your rides.</li>
            <li><b>We keep</b> a list of the fees you paid or told us you paid, with your name, the amounts and the dates, for <Open>{PRIVACY.feesKept}</Open>. We need it for the company’s accounts.</li>
          </ul>
          <p>Your seat ends when the account is deleted, and we can’t bring the account back.</p>
        </Part>

        <Part title="See or correct your details">
          <p>You can ask us what we keep about you, ask us to correct it, or tell us to stop sending WhatsApp messages. If we change something important on this page, we’ll tell you.</p>
        </Part>

        <Part id="contact" title="Ask us">
          <address className="not-italic">
            <b>{BRAND.legalName}</b><br />
            {BRAND.address}<br />
            Email: <a href={`mailto:${BRAND.email}`} className={linkClass}>{BRAND.email}</a><br />
            Phone and WhatsApp: {CONTACTS.map((person, i) => <span key={person.e164}>{i > 0 && ' or '}<a href={`tel:+${person.e164}`} className={`${linkClass} whitespace-nowrap`}>{person.display}</a></span>)}
          </address>
        </Part>
      </main>
      <SiteFooter />
    </div>
  );
}
