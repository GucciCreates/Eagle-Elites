import '@fontsource-variable/archivo/index.css';
import '@fontsource/ibm-plex-mono/latin-500.css';
import './app.css';
import { App as Phone } from '@capacitor/app';
import { Component, useEffect, type ComponentType, type ReactNode } from 'react';
import { createRoot } from 'react-dom/client';
import Login from '@/app/auth/login/page';
import ResetPassword from '@/app/auth/reset-password/page';
import SignUp from '@/app/auth/signup/page';
import Rejected from '@/app/onboarding/pending/page';
import Photos from '@/app/onboarding/photos/page';
import Profile from '@/app/onboarding/profile/page';
import ErrorReporter from '@/components/error-reporter';
import StudentApp from '@/components/student/student-app';
import ErrorScreen from '@/components/ui/error-screen';
import { createClient } from '@/lib/supabase/client';
import { usePathname } from './next';
import NotAStudent from './not-a-student';
import { playOpening } from './opening';
import { HOME, inApp, NOT_A_STUDENT, type Path } from './paths';
import { listenForAlerts } from './phone-alerts';
import UpdateApp, { useTooOld } from './too-old';
import { listenForWebLogin } from './web-login';

const PAGES: Record<Path, ComponentType> = {
  '/auth/login': Login,
  '/auth/signup': SignUp,
  '/auth/reset-password': ResetPassword,
  '/onboarding/profile': Profile,
  '/onboarding/photos': Photos,
  '/onboarding/pending': Rejected,
  [HOME]: StudentApp,
  [NOT_A_STUDENT]: NotAStudent,
};

class Safe extends Component<{ children: ReactNode }, { error: unknown }> {
  state = { error: null as unknown };
  static getDerivedStateFromError = (error: unknown) => ({ error });
  render() {
    return this.state.error ? <ErrorScreen error={this.state.error} retry={() => this.setState({ error: null })} /> : this.props.children;
  }
}

function EaglesElite() {
  const path = usePathname();
  const old = useTooOld();
  // The app opens at "/". The student's own page sends them to log in, or to the step they are at.
  const Page = PAGES[inApp(path) ? path : HOME];
  useEffect(() => {
    void playOpening();
    // Android's back button: closes an open window, else back a page, and out of the app from the first one.
    const listening = Phone.addListener('backButton', ({ canGoBack }) => {
      const dialog = document.querySelector('[role=dialog]');
      if (dialog) dialog.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
      else if (canGoBack) window.history.back();
      else void Phone.exitApp();
    });
    return () => void listening.then((listener) => listener.remove());
  }, []);
  if (old) return <UpdateApp store={old.store} />;
  return <Safe key={path}><Page /></Safe>;
}

listenForAlerts(createClient());
listenForWebLogin(createClient());
createRoot(document.getElementById('app')!).render(<><EaglesElite /><ErrorReporter /></>);
