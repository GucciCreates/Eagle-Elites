import './photos.css';
import { Emblem } from '@/components/brand/logo';
import Icon from '@/components/ui/icons';
import type { JoinProfile } from '@/components/onboarding/photos-step';
import { feeDate } from '@/lib/fees';
import { REQUIRED_KINDS } from '@/lib/onboarding/documents';

/** Who is joining and where from: grey until the office says yes, then gold. */
export default function BoardingPass({ profile, routeName, photos = REQUIRED_KINDS.length }: { profile: JoinProfile; routeName: string | null; /** Required photos sent so far. */ photos?: number }) {
  const approved = profile.status === 'active';
  const checking = profile.status === 'pending';
  const steps = [
    { text: 'Details sent', done: true },
    { text: `Photos: ${photos} of ${REQUIRED_KINDS.length}`, done: photos === REQUIRED_KINDS.length },
    { text: 'Office check', done: false },
  ];
  return (
    <section aria-label="Your boarding pass" className={`st-join-pass st-rise ${approved ? 'is-gold' : ''}`}>
      <div className="flex items-center justify-between gap-3">
        <span className="flex items-center gap-2 text-[14px] font-bold"><Emblem width={30} /> Boarding pass</span>
        <span className="st-join-stamp">{approved ? 'Approved' : checking ? 'Being checked' : 'Locked'}</span>
      </div>
      <p className="mt-4 text-[24px] font-bold leading-tight tracking-[-0.03em] [overflow-wrap:anywhere]">{profile.full_name}</p>
      <dl className="mt-3 grid grid-cols-2 gap-x-4 gap-y-3 border-t border-current/15 pt-3">
        <div className="col-span-2">
          <dt className="st-join-dt">Route</dt>
          <dd className="text-[15.5px] font-semibold">{routeName ?? 'Not chosen yet'}</dd>
        </div>
        <div>
          <dt className="st-join-dt">Pickup stop</dt>
          <dd className="text-[15.5px] font-semibold">{profile.pickup_area || 'Not chosen yet'}</dd>
        </div>
        <div>
          <dt className="st-join-dt">{approved ? 'First ride from' : 'Campus'}</dt>
          <dd className="text-[15.5px] font-semibold">{approved && profile.fee_start_date ? feeDate(profile.fee_start_date) : profile.institution || 'Not chosen yet'}</dd>
        </div>
      </dl>
      {!approved && <ol className="mt-4 flex flex-wrap gap-x-4 gap-y-1.5 border-t border-current/15 pt-3 text-[13px] font-semibold">
        {steps.map((step) => (
          <li key={step.text} className="flex items-center gap-1.5">
            <span aria-hidden="true" className={`grid h-[18px] w-[18px] place-items-center rounded-full border border-current ${step.done ? '' : 'opacity-60'}`}>{step.done && <Icon name="check" size={11} strokeWidth={3} />}</span>
            {step.text}
            <span className="sr-only">{step.done ? '(done)' : '(not done yet)'}</span>
          </li>
        ))}
      </ol>}
    </section>
  );
}
