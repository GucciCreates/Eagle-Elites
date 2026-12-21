'use client';

import { useState } from 'react';
import Icon from '@/components/ui/icons';

type Item = { q: string; a: string };

const INITIAL_COUNT = 6;

/**
 * Compact 2-column FAQ accordion styled with river-blue plus icons, sun-gold
 * minus icons, and all items kept in the DOM for FAQPage structured data.
 */
export default function FaqList({ items }: { items: readonly Item[] }) {
  const [expanded, setExpanded] = useState(false);
  const extra = Math.max(0, items.length - INITIAL_COUNT);

  return (
    <div>
      <div className="grid gap-x-8 gap-y-0 md:grid-cols-2 md:items-start">
        {items.map((item, i) => (
          <details
            key={item.q}
            open={i === 0}
            className={`group border-b border-[#E4E2DC] [&_summary::-webkit-details-marker]:hidden ${i >= INITIAL_COUNT && !expanded ? 'hidden' : ''}`}
          >
            <summary className="flex min-h-14 cursor-pointer list-none items-center justify-between gap-4 py-4 text-[15.5px] font-medium leading-6 text-[#101418] transition hover:text-[#1F6F99]">
              <span>{item.q}</span>
              <Icon name="plus" size={17} className="shrink-0 text-[#2FA6DE] transition group-open:hidden group-hover:text-[#1F6F99]" />
              <Icon name="minus" size={17} className="hidden shrink-0 text-[#F4B400] group-open:block" />
            </summary>
            <p className="ee-enter pb-5 text-[14.5px] leading-6 text-[#56606B]">{item.a}</p>
          </details>
        ))}
      </div>

      {extra > 0 && (
        <button
          type="button"
          onClick={() => setExpanded((v) => !v)}
          aria-expanded={expanded}
          className="mt-5 inline-flex items-center gap-1.5 text-[14.5px] font-semibold text-[#101418] underline decoration-[#F4B400] decoration-2 underline-offset-4 transition hover:text-[#8A6200]"
        >
          {expanded ? 'Show fewer questions' : `Show ${extra} more questions`}
          <Icon name={expanded ? 'minus' : 'arrow-right'} size={15} />
        </button>
      )}
    </div>
  );
}
