import { IconTile } from '@/components/ui/icons';
import { whatsappLinkTo } from '@/lib/brand';
import { normalizePkPhone } from '@/lib/phone';

export type UnfinishedRow = { id: string; full_name: string | null; email: string | null; phone: string | null; status: string; created_at: string };

/** Sign-ups that stopped before the office could check them. */
export const UNFINISHED = ['incomplete', 'payment_pending'];

/** Database times without a zone are UTC. */
const daysAgo = (iso: string) => {
  const days = Math.floor((Date.now() - new Date(/[zZ]|[+-]\d\d:?\d\d$/.test(iso) ? iso : `${iso}Z`).getTime()) / 864e5);
  return days < 1 ? 'today' : days === 1 ? '1 day ago' : `${days} days ago`;
};

/** Who started signing up and stopped, newest first, so the office can help. */
export default function Unfinished({
  people,
  standalone = false,
  filtered = false,
  onClearSearch,
}: {
  people: UnfinishedRow[];
  standalone?: boolean;
  filtered?: boolean;
  onClearSearch?: () => void;
}) {
  if (!people.length && !standalone) return null;
  return (
    <section aria-labelledby="unfinished" className={standalone ? '' : 'mt-12'}>
      <h2 id="unfinished" className="text-[22px] font-bold tracking-[-0.025em]">Didn’t finish signing up</h2>
      <p className="mt-0.5 text-[15px] tabular-nums text-[var(--p-mute)]">{people.length} {people.length === 1 ? 'person' : 'people'} · newest first</p>
      {people.length === 0 ? (
        <div className="mt-4 rounded-2xl border border-[var(--p-line)] bg-[var(--p-card)] px-6 py-14 text-center shadow-[var(--e-1)]">
          <IconTile name={filtered ? 'search' : 'users'} className="mx-auto" />
          <p className="mt-4 text-[17px] font-semibold tracking-[-0.015em]">
            {filtered ? 'No matching sign-ups' : 'Everyone finished signing up'}
          </p>
          {filtered && onClearSearch && (
            <button type="button" onClick={onClearSearch} className="ee-btn ee-btn-secondary mt-4">
              Clear search
            </button>
          )}
        </div>
      ) : (
      <ul className="mt-4 divide-y divide-[var(--p-line)] rounded-2xl border border-[var(--p-line)] bg-[var(--p-card)] px-4 shadow-[var(--e-1)] sm:px-6">
        {people.map((person) => {
          const name = person.full_name?.trim() || 'No name yet';
          const missing = person.status === 'incomplete' ? 'their details' : 'CNIC photos';
          const phone = normalizePkPhone(person.phone);
          const hello = `Hi ${person.full_name?.trim().split(/\s+/)[0] || 'there'}, this is Eagles Elite. You started signing up but didn’t finish. We only need your ${person.status === 'incomplete' ? 'details' : 'CNIC photos'}. Can we help?`;
          const link = 'ee-btn ee-btn-secondary min-h-11 flex-none px-4 text-sm';
          return (
            <li key={person.id} className="flex items-center gap-3 py-3.5">
              <div className="min-w-0 flex-1">
                <p className="font-semibold [overflow-wrap:anywhere]">{name}</p>
                <p className="text-sm tabular-nums text-[var(--p-mute)]"><span className="whitespace-nowrap">Missing {missing} ·</span> <span className="whitespace-nowrap">started {daysAgo(person.created_at)}</span></p>
              </div>
              {phone
                ? <a href={whatsappLinkTo(phone, hello)} target="_blank" rel="noreferrer" aria-label={`WhatsApp ${name}`} className={link}>WhatsApp</a>
                : person.email && <a href={`mailto:${person.email}`} aria-label={`Email ${name}`} className={link}>Email</a>}
            </li>
          );
        })}
      </ul>
      )}
    </section>
  );
}
