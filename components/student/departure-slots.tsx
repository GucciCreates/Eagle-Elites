'use client';

import Icon from '@/components/ui/icons';
import { CardHead, PrimaryButton } from '@/components/student/ui';
import type { DepartureGroup, DepartureSelection, DepartureSlot } from '@/lib/dashboard/student';

/** Today's departure slots for the student's department group (closes 10:00 AM). */
export default function DepartureSlots({
  group,
  slots,
  selectedId,
  onSelect,
  mine,
  closed,
  saving,
  onSave,
}: {
  group: DepartureGroup;
  slots: DepartureSlot[];
  selectedId: string;
  onSelect: (id: string) => void;
  mine: DepartureSelection | null;
  closed: boolean;
  saving: boolean;
  onSave: () => void;
}) {
  const confirmed = mine ? slots.find((slot) => slot.id === mine.slot_id) : null;
  return (
    <section aria-labelledby="slots-title" className="st-card st-rise-4 p-5 sm:p-6">
      <CardHead
        id="slots-title"
        title="Today's departure"
        hint={`${group.university} · ${group.department}`}
        action={confirmed ? <span className="rounded-full bg-[var(--st-good-soft)] px-2.5 py-1 text-xs font-bold text-[var(--st-good-text)]">Chosen</span> : undefined}
      />
      <div role="radiogroup" aria-label="Departure slots" className="grid gap-2 sm:grid-cols-2">
        {slots.map((slot) => {
          const on = selectedId === slot.id;
          const available = slot.status === 'available';
          return (
            <button
              key={slot.id}
              type="button"
              role="radio"
              aria-checked={on}
              disabled={!available || closed}
              onClick={() => onSelect(slot.id)}
              className={`st-press flex items-center gap-3 rounded-2xl border p-3.5 text-left disabled:opacity-50 ${on ? 'border-[var(--st-gold)] bg-[var(--st-gold-soft)]' : 'border-[var(--st-line-strong)]'}`}
            >
              <span className={`grid h-6 w-6 shrink-0 place-items-center rounded-full border-2 ${on ? 'border-[var(--st-gold)] bg-[var(--st-gold)] text-[#06080c]' : 'border-zinc-600'}`}>
                {on && <Icon name="check" size={14} strokeWidth={3} />}
              </span>
              <span className="min-w-0">
                <span className="block text-[15px] font-semibold">Leaves {slot.departure_time}</span>
                <span className="block text-xs text-[var(--st-muted)]">
                  Pickup {slot.pickup_time}
                  {!available ? ' · Full' : slot.notes ? ` · ${slot.notes}` : ''}
                </span>
              </span>
            </button>
          );
        })}
      </div>
      {closed ? (
        <p className="mt-3 text-sm text-[var(--st-muted)]">Choosing closed at 10:00 AM{confirmed ? `. Yours: leaves ${confirmed.departure_time}.` : '.'}</p>
      ) : (
        <PrimaryButton className="mt-4" onClick={onSave} disabled={!selectedId || saving || selectedId === mine?.slot_id} busy={saving}>
          {saving ? 'Saving…' : selectedId === mine?.slot_id ? 'Slot chosen' : 'Choose this slot'}
        </PrimaryButton>
      )}
    </section>
  );
}
