import { ToastProvider } from '@/components/ui/toast';

/** Every admin page shares one toast for "saved" / "couldn't save" feedback. */
export default function AdminLayout({ children }: LayoutProps<'/admin'>) {
  return <ToastProvider>{children}</ToastProvider>;
}
