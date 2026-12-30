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
                  className={`ee-fold group border-b border-[#E4E2DC] [&_summary::-webkit-details-marker]:hidden ${i >= INITIAL_COUNT && !expanded ? 'hidden' : ''}`}
                >
                  <summary className="flex min-h-16 cursor-pointer list-none items-center justify-between gap-4 py-4 text-[16px] font-semibold leading-6 tracking-[-0.012em] text-[#101418] transition-colors hover:text-[#56606B]">
                    <span>{item.q}</span>
                    <Icon name="plus" size={18} className="shrink-0 text-[#56606B] transition-transform duration-300 ease-[var(--ease)] group-open:rotate-45" />
                  </summary>
                  <p className="max-w-[60ch] pb-6 pr-8 text-[15.5px] leading-[1.6] text-[#56606B]">{item.a}</p>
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
          className="ee-btn ee-btn-secondary mt-6 min-h-11 px-4 text-[14.5px]"
        >
          {expanded ? 'Show fewer questions' : `Show ${extra} more questions`}
          <Icon name={expanded ? 'minus' : 'plus'} size={15} />
        </button>
      )}
    </div>
  );
}
