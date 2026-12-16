'use client';

import { EditArea } from './kit';
import { useState } from 'react';
import { createClient } from '@/lib/supabase/client';
import { notifyWhatsApp } from '@/lib/whatsapp/client';
import { useToaster } from '@/components/ui/toast';
import { sayWhatsAppWith } from '@/components/admin/whatsapp-feedback';
import type { DepartureGroup, Notification } from '@/components/admin/dashboard-types';

/** Admin › People › Announcements: send a notice to everyone, a route, a university or a departure group. */
export default function AnnouncementsTab({ canEdit = true, notifications, notificationTotal, departureGroups, universities, setNotifications, setNotificationTotal, logAdminActivity }: { canEdit?: boolean; notifications: Notification[]; notificationTotal: number; departureGroups: DepartureGroup[]; universities: string[]; setNotifications: React.Dispatch<React.SetStateAction<Notification[]>>; setNotificationTotal: React.Dispatch<React.SetStateAction<number>>; logAdminActivity: (action: string, details: Record<string, unknown>) => Promise<void> }) {
  const [supabase] = useState(() => createClient());
  const say = useToaster();
  const sayWhatsApp = sayWhatsAppWith(say);

  const [announcementTitle, setAnnouncementTitle] = useState('');
  const [announcementMessage, setAnnouncementMessage] = useState('');
  const [sendingAnnouncement, setSendingAnnouncement] = useState(false);
  const [announcementSuccess, setAnnouncementSuccess] = useState(false);
  const [announcementWhatsApp, setAnnouncementWhatsApp] = useState(false);
  const [announcementTargetType, setAnnouncementTargetType] = useState('all');
  const [announcementTargetValue, setAnnouncementTargetValue] = useState('');
  const [resendingId, setResendingId] = useState<string | null>(null);

  const handleSendAnnouncement = async () => {
    if (!announcementTitle.trim() || !announcementMessage.trim()) return;
    setSendingAnnouncement(true);

    const { data, error } = await supabase
      .from('notifications')
      .insert({
        title: announcementTitle,
        message: announcementMessage,
        type: 'general',
        target_type: announcementTargetType,
        target_value: ['university', 'departure_group'].includes(announcementTargetType) ? announcementTargetValue : null,
      })
      .select()
      .single();

    if (error || !data) {
      say('error', `Announcement failed: ${error?.message ?? 'Could not save the announcement.'}`);
      setSendingAnnouncement(false);
      return;
    }
    void logAdminActivity('Posted announcement', { title: announcementTitle, audience: announcementTargetType });
    setNotifications((prev) => [data as Notification, ...prev]);
    setNotificationTotal((total) => total + 1);

    if (data && announcementWhatsApp) {
      const result = await notifyWhatsApp({
        event: 'announcement',
        title: announcementTitle,
        message: announcementMessage,
        targetType: announcementTargetType,
        targetValue: announcementTargetValue || null,
      });
      sayWhatsApp(result);
    }

    setAnnouncementTitle('');
    setAnnouncementMessage('');
    setAnnouncementSuccess(true);
    setTimeout(() => setAnnouncementSuccess(false), 3000);
    setSendingAnnouncement(false);
  };

  const handleResendAnnouncement = async (item: Notification) => {
    if (
      !window.confirm(
        'Send this announcement to its saved audience on WhatsApp?',
      )
    )
      return;
    setResendingId(item.id);
    const result = await notifyWhatsApp({
      event: 'announcement',
      title: item.title,
      message: item.message,
      targetType: item.target_type ?? 'all',
      targetValue: item.target_value ?? null,
    });
    sayWhatsApp(result);
    setResendingId(null);
  };

  return (
    <EditArea canEdit={canEdit}><div className="grid grid-cols-1 gap-6 lg:grid-cols-[1.1fr_0.9fr]">
      <div className="rounded-2xl border border-zinc-800 bg-zinc-900/80 p-5">
        <h2 className="mb-4 text-xl font-semibold text-white">
          Send Announcement
        </h2>

        <div className="space-y-4">
          <input aria-label="Announcement title"
            value={announcementTitle}
            onChange={(event) => setAnnouncementTitle(event.target.value)}
            placeholder="Announcement title"
            className="w-full rounded-xl border border-zinc-700 bg-zinc-800 px-4 py-3 text-white placeholder:text-zinc-600 outline-none focus:border-yellow-400"
          />

          <textarea aria-label="Announcement message"
            value={announcementMessage}
            onChange={(event) =>
              setAnnouncementMessage(event.target.value)
            }
            rows={5}
            placeholder="Write your announcement..."
            className="w-full resize-none rounded-xl border border-zinc-700 bg-zinc-800 px-4 py-3 text-white placeholder:text-zinc-600 outline-none focus:border-yellow-400"
          />

          <div className="grid gap-3 sm:grid-cols-2">
            <label className="sr-only" htmlFor="announcement-audience">Announcement audience</label>
            <select id="announcement-audience" value={announcementTargetType} onChange={(event) => { setAnnouncementTargetType(event.target.value); setAnnouncementTargetValue(''); }} className="rounded-xl border border-zinc-700 bg-zinc-800 px-4 py-3 text-sm text-white outline-none focus:border-yellow-400">
              <option value="all">All students</option><option value="university">One university</option><option value="departure_group">One departure group</option><option value="unpaid">Unpaid students</option><option value="faculty">Faculty</option>
            </select>
            {announcementTargetType === 'university' ? <select aria-label="Choose university" value={announcementTargetValue} onChange={(event) => setAnnouncementTargetValue(event.target.value)} className="rounded-xl border border-zinc-700 bg-zinc-800 px-4 py-3 text-sm text-white outline-none focus:border-yellow-400"><option value="">Choose university</option>{universities.map((university) => <option key={university} value={university}>{university}</option>)}</select> : announcementTargetType === 'departure_group' ? <select aria-label="Choose departure group" value={announcementTargetValue} onChange={(event) => setAnnouncementTargetValue(event.target.value)} className="rounded-xl border border-zinc-700 bg-zinc-800 px-4 py-3 text-sm text-white outline-none focus:border-yellow-400"><option value="">Choose departure group</option>{departureGroups.map((group) => <option key={group.id} value={group.id}>{group.university} · {group.department}</option>)}</select> : <p className="self-center text-xs text-zinc-500">Audience: {announcementTargetType === 'all' ? 'every student' : announcementTargetType === 'unpaid' ? 'students with unpaid fees' : announcementTargetType}</p>}
          </div>

          <label className="flex items-center gap-2 text-sm text-zinc-300">
            <input
              type="checkbox"
              checked={announcementWhatsApp}
              onChange={(event) =>
                setAnnouncementWhatsApp(event.target.checked)
              }
              className="h-4 w-4 accent-yellow-400"
            />
            Also send on WhatsApp to opted-in students
          </label>

          {announcementSuccess && (
            <div className="rounded-xl border border-emerald-500/20 bg-emerald-500/10 px-4 py-3 text-sm text-emerald-300">
            Announcement sent to the selected audience.
            </div>
          )}

          <button
            type="button"
            onClick={handleSendAnnouncement}
            disabled={sendingAnnouncement || !announcementTitle.trim() || !announcementMessage.trim() || (['university', 'departure_group'].includes(announcementTargetType) && !announcementTargetValue)}
            className="rounded-xl bg-gradient-to-r from-[#e8bb40] via-[#f1cf6c] to-[#d39f25] px-5 py-3 text-sm font-semibold text-slate-950 shadow-[0_15px_30px_rgba(232,187,64,0.3)] disabled:cursor-not-allowed disabled:opacity-50"
          >
            {sendingAnnouncement
              ? 'Sending...'
              : `Send to ${announcementTargetType === 'all' ? 'All Students' : announcementTargetType === 'unpaid' ? 'Unpaid Students' : announcementTargetType === 'faculty' ? 'Faculty' : 'Selected Group'} →`}
          </button>
        </div>
      </div>

      <div className="rounded-2xl border border-zinc-800 bg-zinc-900/80 p-5">
        <h2 className="mb-4 text-xl font-semibold text-white">
          Previous Announcements
        </h2>
        {notificationTotal > notifications.length && (
          <p className="-mt-2 mb-4 text-xs text-zinc-500">Showing the latest {notifications.length} of {notificationTotal}.</p>
        )}

        <div className="space-y-3">
          {notifications.length === 0 ? (
            <p className="text-zinc-400">No announcements yet</p>
          ) : (
            notifications.map((item) => (
              <div
                key={item.id}
                className="rounded-2xl border border-zinc-800 bg-zinc-950/70 p-3"
              >
                <p className="font-medium text-white">{item.title}</p>
                <p className="mt-1 text-sm text-zinc-300">
                  {item.message}
                </p>
                <div className="mt-2 flex items-center justify-between gap-3">
                  <p className="text-[10px] uppercase tracking-[0.2em] text-zinc-500">
                    {new Date(item.created_at).toLocaleDateString(
                      'en-PK',
                      {
                        weekday: 'short',
                        month: 'short',
                        day: 'numeric',
                      },
                    )}
                  </p>
                  <button
                    type="button"
                    disabled={resendingId === item.id}
                    onClick={() => handleResendAnnouncement(item)}
                    className="rounded-lg border border-zinc-700 px-2 py-1 text-[11px] text-zinc-300 transition hover:bg-zinc-800 hover:text-white disabled:opacity-50"
                  >
                    {resendingId === item.id
                      ? 'Sending…'
                      : 'Send on WhatsApp'}
                  </button>
                </div>
              </div>
            ))
          )}
        </div>
      </div>
    </div></EditArea>
  );
}
