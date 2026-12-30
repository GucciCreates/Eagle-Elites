import Link from 'next/link';
import { Fragment } from 'react';

const ROLES = [
  ['student', 'Student login', '/auth/login'],
  ['driver', 'Driver login', '/driver/login'],
  ['admin', 'Admin login', '/admin/login'],
] as const;

const linkStyle = 'inline-flex min-h-11 items-center rounded text-zinc-300 underline-offset-4 transition-colors hover:text-white hover:underline';

/** The quiet bar under every login form: the other logins, and the demo for visitors. */
export default function RoleLinks({ current, onDemo }: { current: 'student' | 'driver' | 'admin'; onDemo?: () => void }) {
  return (
    <p className="mt-6 border-t border-zinc-800 pt-3 text-sm text-zinc-400">
      {current === 'student' && 'Staff: '}
      {ROLES.filter(([role]) => role !== current).map(([role, label, href], index) => (
        <Fragment key={role}>
          {index > 0 && <span aria-hidden="true"> · </span>}
          <Link href={href} className={linkStyle}>{label}</Link>
        </Fragment>
      ))}
      {onDemo && (
        <>
          <span aria-hidden="true"> · </span>
          <button type="button" onClick={onDemo} className={linkStyle}>Try the demo</button>
        </>
      )}
    </p>
  );
}
