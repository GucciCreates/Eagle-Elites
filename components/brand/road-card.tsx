import type { ReactNode } from 'react';
import './road-card.css';

export type RoadStop = {
  name: ReactNode;
  /** A smaller line under the name. */
  note?: ReactNode;
  /** "8:30 AM". Without one: not coming. */
  time: string | null;
  /** Where the student gets on: a gold dot and a smaller time. */
  pickup?: boolean;
  /** Already gone: quieter than what is still to come. */
  past?: boolean;
};

/** The gold next-ride card: the day as a road. Every size follows the font size, so a smaller font makes a smaller card. */
export default function RoadCard({ day, stops = [], children, className = '' }: { day: ReactNode; stops?: RoadStop[]; children?: ReactNode; className?: string }) {
  return (
    <div className={`rc ${className}`}>
      <div>{day}</div>
      {children}
      {stops.length > 0 && (
        <ol>
          {stops.map(({ name, note, time, pickup, past }, index) => {
            const [clock, half] = (time ?? '').split(' ');
            return (
              <li key={index} className={pickup ? 'rc-pickup' : past ? 'rc-past' : time ? undefined : 'rc-off'}>
                <div className="rc-row"><strong>{name}</strong><b>{time ? <>{clock}<small> {half}</small></> : 'Not coming'}</b></div>
                {note && <p><span>{note}</span></p>}
              </li>
            );
          })}
        </ol>
      )}
    </div>
  );
}
