import type { Metadata } from 'next';
import StudentApp from '@/components/student/student-app';

export const metadata: Metadata = {
  title: 'My rides',
  robots: { index: false, follow: false },
};

export default function Page() {
  return <StudentApp />;
}
