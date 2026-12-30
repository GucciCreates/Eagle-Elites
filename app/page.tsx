import type { Metadata } from 'next';
import { cacheLife } from 'next/cache';
import LandingPage from '@/components/marketing/landing-page';
import VisitBeacon from '@/components/marketing/visit-beacon';
import { getLandingData } from '@/lib/public/landing-data';

export const metadata: Metadata = {
  title: {
    absolute: 'Eagles Elite | Student & Staff Transport in Islamabad, Rawalpindi & Wah Cantt',
  },
  description:
    'Daily vans to campus for students and staff. One clear monthly fare, your own times for each day, and your stop and pickup time in the app. Reserve your seat in minutes.',
  alternates: { canonical: '/' },
};

export default async function Page() {
  'use cache';
  cacheLife('minutes');

  const data = await getLandingData();
  return (
    <>
      <LandingPage data={data} />
      <VisitBeacon step="home" />
    </>
  );
}
