import type { NotifyResponse } from '@/lib/whatsapp/client';
import type { ToastTone, useToaster } from '@/components/ui/toast';

/** How a WhatsApp send went, as a toast tone. */
export function whatsAppTone(result: NotifyResponse): ToastTone {
  if (!result.ok) return 'error';
  if (result.configured === false || (result.failed ?? 0) > 0) return 'warn';
  return 'ok';
}

/** One line for the toast after a WhatsApp send. */
export function describeWhatsApp(result: NotifyResponse) {
  if (!result.ok) return `WhatsApp: ${result.error ?? 'failed'}`;
  if (result.configured === false)
    return 'WhatsApp is not configured; nothing sent.';
  return `WhatsApp: ${result.sent ?? 0} sent, ${result.failed ?? 0} failed, ${result.skipped ?? 0} skipped.`;
}

/** Wraps a toaster so admin screens can report a WhatsApp send in one call. */
export function sayWhatsAppWith(say: ReturnType<typeof useToaster>) {
  return (result: NotifyResponse) => say(whatsAppTone(result), describeWhatsApp(result));
}
