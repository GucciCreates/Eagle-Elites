'use client';

import { useState } from 'react';
import RideCard from '@/components/marketing/ride-card';
import { Glyph } from '@/components/onboarding/photo-ui';
import Icon, { type IconName } from '@/components/ui/icons';
import { BRAND } from '@/lib/brand';

type Tab = 'rides' | 'departure' | 'fees';

const TABS: { id: Tab; label: string; icon: IconName }[] = [
  { id: 'rides', label: 'Rides', icon: 'van' },
  { id: 'departure', label: 'Departure', icon: 'home' },
  { id: 'fees', label: 'Fees', icon: 'wallet' },
];

const WEEK = [
  ['Thu', '8:30 AM', '2:30 PM'],
  ['Fri', '9:50 AM', '4:30 PM'],
] as const;

/** The week the sample is in: tomorrow is Thursday, as on the Rides card. */
const DAYS = [['Mon', 11], ['Tue', 12], ['Wed', 13], ['Thu', 14], ['Fri', 15]] as const;

const DEPARTURES = ['1:30 PM', '2:30 PM', '4:30 PM', 'Not coming'] as const;

const Dot = () => <span className="ml-1.5 inline-block h-1.5 w-1.5 rounded-full bg-[#1E9B47] align-[0.08em]" />;
const Chevron = () => <Glyph name="chevron" size={13} className="text-[#56606B]" />;

/**
 * The student app in a phone, with sample times. Its three tabs answer to a tap; for a screen reader it is one picture,
 * so the keyboard passes it by.
 */
export default function StudentAppPreview({ campus }: { campus: string }) {
  const [tab, setTab] = useState<Tab>('rides');
  const [pickedDep, setPickedDep] = useState<string>('2:30 PM');

  return (
    <div
      role="img"
      aria-label={`Example of the student app: arrival and departure times for ${campus}, and the stop to be at`}
      className="relative mx-auto flex w-full max-w-[23.5rem] select-none items-center justify-center py-2"
    >
      <div className="relative">
        <div className="ee-phone-frame w-[296px]">
          <div className="ee-phone-screen text-[#101418]">
            <div className="flex items-center justify-between gap-2 border-b border-[#E4E2DC] bg-white px-3.5 pb-2.5 pt-4">
              <div className="flex items-center gap-2">
                {/* eslint-disable-next-line @next/next/no-img-element -- small, already sized file */}
                <img src={BRAND.emblemSrc} alt="" width={28} height={28} />
                <p className="text-[14px] font-bold tracking-tight">{BRAND.name}</p>
              </div>
              <span className="rounded-full bg-[#EAF6FD] px-2 py-0.5 text-[11px] font-semibold text-[#1F6F99]">{campus}</span>
            </div>

            <div key={tab} aria-hidden="true" className="ee-enter min-h-[430px] space-y-2.5 bg-[#FBFAF6] px-3 pb-3.5 pt-3">
              {tab === 'rides' && (
                <>
                  <RideCard compact />
                  <div className="grid grid-cols-2 gap-2 text-center text-[12px] font-semibold">
                    <span className="rounded-[10px] bg-[#101418] py-2 text-white">Change</span>
                    <span className="rounded-[10px] border border-[#CFCBC0] bg-white py-2">Not coming</span>
                  </div>
                  <div className="rounded-2xl border border-[#E4E2DC] bg-white px-3.5 pb-1 pt-2.5 text-[12px]">
                    <p className="text-[13px] font-bold">My week</p>
                    {WEEK.map(([day, arrival, departure]) => (
                      <div key={day} className="grid grid-cols-[2.9rem_1fr_auto] items-center border-b border-[#E4E2DC] py-2 leading-[1.45] last:border-0">
                        <span><b>{day}</b><Dot /></span>
                        <span className="tabular-nums">
                          {[[arrival, 'arrival'], [departure, 'departure']].map(([time, name]) => (
                            <span key={name} className="block"><span className="inline-block min-w-[4.3em]">{time}</span> <span className="text-[#56606B]">{name}</span></span>
                          ))}
                        </span>
                        <Chevron />
                      </div>
                    ))}
                  </div>
                </>
              )}

              {tab === 'departure' && (
                <>
                  <div className="grid grid-cols-5 gap-1 rounded-xl bg-[#F4F2EC] p-0.5 text-center text-[11px] font-semibold leading-[1.25]">
                    {DAYS.map(([day, date]) => (
                      <span key={day} className={`rounded-[10px] border py-1.5 ${day === 'Thu' ? 'border-[#E4E2DC] bg-white shadow-[0_1px_2px_rgba(16,20,24,0.04)]' : `border-transparent ${date < 14 ? 'opacity-45' : ''}`}`}>
                        {day}
                        <span className={`block text-[10.5px] ${day === 'Thu' ? 'text-[#7A5600]' : 'font-medium text-[#56606B]'}`}>{date}</span>
                      </span>
                    ))}
                  </div>
                  <div className="rounded-2xl border border-[#E4E2DC] bg-white p-3.5">
                    <p className="text-[12px]"><b>Tomorrow</b>, Thursday</p>
                    <p className="mt-0.5 text-balance text-[17px] font-bold leading-[1.15] tracking-tight">When do you want to go home?</p>
                    <div className="mt-2.5 grid grid-cols-2 gap-1.5 text-[12px] font-semibold tabular-nums">
                      {DEPARTURES.map((slot) => {
                        const active = slot === pickedDep;
                        return (
                          <button
                            key={slot}
                            type="button"
                            tabIndex={-1}
                            aria-pressed={active}
                            onClick={() => setPickedDep(slot)}
                            className={`min-h-9 rounded-xl border px-2 py-1.5 transition-colors ${
                              active
                                ? 'border-[#B28300] bg-[#FFF6DB] text-[#7A5600]'
                                : 'border-[#CFCBC0] bg-white text-[#101418] hover:bg-[#FBFAF6]'
                            }`}
                          >
                            {slot}
                          </button>
                        );
                      })}
                    </div>
                    <p className="mt-2.5 text-[11px] text-[#56606B]">Tap a time to save it for this Thursday only.</p>
                  </div>
                  <div className="flex items-center justify-between px-0.5 py-1 text-[11.5px]">
                    <span className="text-[#56606B]">Change departure until</span>
                    <b className="tabular-nums">10:00 AM tomorrow</b>
                  </div>
                  <div className="rounded-2xl border border-[#E4E2DC] bg-white px-3.5 pb-1 pt-2.5 text-[12px]">
                    <p className="text-[13px] font-bold">My departures</p>
                    {[['Thu', pickedDep], ['Fri', '4:30 PM']].map(([day, time]) => (
                      <div key={day} className="grid min-h-8 grid-cols-[2.9rem_1fr_auto] items-center border-b border-[#E4E2DC] tabular-nums last:border-0">
                        <b>{day}</b>
                        <span className={time === 'Not coming' ? 'text-[#56606B]' : 'font-semibold'}>{time === 'Not coming' ? 'No ride home' : time}</span>
                        {day !== 'Thu' && <Chevron />}
                      </div>
                    ))}
                  </div>
                </>
              )}

              {tab === 'fees' && (
                <>
                  <div className="rounded-2xl border border-[#E4E2DC] bg-white p-3.5">
                    <div className="flex items-center justify-between gap-2">
                      <p className="text-[18px] font-extrabold tracking-tight tabular-nums">PKR 8,000</p>
                      <span className="rounded-full border border-[#15703A]/20 bg-[#E8F6EC] px-2.5 py-0.5 text-[11px] font-semibold text-[#15703A]">Paid</span>
                    </div>
                    <dl className="mt-2.5 divide-y divide-[#E4E2DC] text-[12px] tabular-nums">
                      <div className="flex justify-between py-1.5"><dt className="text-[#56606B]">Paid until</dt><dd className="font-semibold">14 Jan</dd></div>
                      <div className="flex justify-between py-1.5"><dt className="text-[#56606B]">Next fee</dt><dd className="font-semibold">15 Jan</dd></div>
                      <div className="flex justify-between py-1.5"><dt className="text-[#56606B]">Date of joining</dt><dd className="font-semibold">15 Sep 2026</dd></div>
                    </dl>
                  </div>
                  <div className="rounded-2xl border border-[#E4E2DC] bg-white px-3.5 py-2.5 text-[12px]">
                    <p className="text-[13px] font-bold">Payment history</p>
                    <div className="mt-1.5 divide-y divide-[#E4E2DC] tabular-nums">
                      {[
                        ['PKR 8,000', '15 Dec · Receipt'],
                        ['PKR 8,000', '15 Nov · Receipt'],
                      ].map(([amt, meta]) => (
                        <div key={meta} className="flex items-center justify-between py-2">
                          <div>
                            <p className="font-semibold">{amt}</p>
                            <p className="text-[11px] text-[#56606B]">{meta}</p>
                          </div>
                          <span className="rounded-full bg-[#E8F6EC] px-2 py-0.5 text-[10.5px] font-semibold text-[#15703A]">Paid</span>
                        </div>
                      ))}
                    </div>
                  </div>
                </>
              )}
            </div>

            <div className="grid grid-cols-3 gap-1 border-t border-[#E4E2DC] bg-white px-2 pb-3.5 pt-2 text-center text-[11.5px] font-semibold">
              {TABS.map((item) => {
                const active = tab === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    tabIndex={-1}
                    aria-pressed={active}
                    onClick={() => setTab(item.id)}
                    className={`flex min-h-11 flex-col items-center justify-center gap-0.5 rounded-xl py-1.5 transition-colors ${
                      active
                        ? 'bg-[#FFF6DB] text-[#7A5600] shadow-[inset_0_0_0_1px_rgba(178,131,0,0.16)]'
                        : 'text-[#56606B] hover:text-[#101418]'
                    }`}
                  >
                    <Icon name={item.icon} size={16} />
                    <span>{item.label}</span>
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
