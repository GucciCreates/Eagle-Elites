'use client';

import { useState } from 'react';
import Icon from '@/components/ui/icons';

type Item = { q: string; a: string };

const INITIAL_COUNT = 6;
const COLUMN_COUNT = INITIAL_COUNT / 2;

/** FAQ accordion in two independent columns. Every item stays in the DOM for the FAQPage data. */
export default function FaqList({ items }: { items: readonly Item[] }) {
  const [expanded, setExpanded] = useState(false);
  const extra = Math.max(0, items.length - INITIAL_COUNT);

  return (
    <div>
      <div className="grid gap-x-12 md:grid-cols-2 md:items-start">
        {[0, 1].map((column) => (
          <div key={column}>
            {items.map((item, i) => {
              // Questions 1–3 and 7–9 on the left, 4–6 and 10–12 on the right.
              if (Math.floor(i / COLUMN_COUNT) % 2 !== column) return null;
              return (
                <details
                  key={item.q}
                  open={i === 0}
                  className={`group border-b border-[#E4E2DC] [&_summary::-webkit-details-marker]:hidden ${i >= INITIAL_COUNT && !expanded ? 'hidden' : ''}`}
                >
                  <summary className="flex min-h-14 cursor-pointer list-none items-center justify-between gap-4 py-4 text-[16px] font-semibold leading-6 text-[#101418] transition-colors hover:text-[#1F6F99]">
                    <span>{item.q}</span>
                    <Icon name="plus" size={18} className="shrink-0 text-[#1F6F99] transition-transform duration-200 group-open:rotate-45" />
                  </summary>
                  <p className="ee-enter max-w-[62ch] pb-5 text-[15px] leading-6 text-[#56606B]">{item.a}</p>
                </details>
              );
            })}
          </div>
        ))}
      </div>

      {extra > 0 && (
        <button
          type="button"
          onClick={() => setExpanded((v) => !v)}
          aria-expanded={expanded}
          className="mt-3 inline-flex min-h-11 items-center gap-1.5 text-[14.5px] font-semibold text-[#101418] underline decoration-[#F4B400] decoration-2 underline-offset-4 transition hover:text-[#8A6200]"
        >
          {expanded ? 'Show fewer questions' : `Show ${extra} more questions`}
          <Icon name={expanded ? 'minus' : 'plus'} size={15} />
        </button>
      )}
    </div>
  );
}
