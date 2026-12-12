'use client';

import { useState } from 'react';
import { IconTile } from '@/components/ui/icons';
import { createClient } from '@/lib/supabase/client';
import { useToaster } from '@/components/ui/toast';
import type { HelpMessage } from '@/components/admin/dashboard-types';

/** Admin › People › Messages: help requests from students, with reply, urgent and read flags. */
export default function MessagesTab({ helpMessages, setHelpMessages, openMessages, unreadMessages, logAdminActivity }: { helpMessages: HelpMessage[]; setHelpMessages: React.Dispatch<React.SetStateAction<HelpMessage[]>>; openMessages: number; unreadMessages: number; logAdminActivity: (action: string, details: Record<string, unknown>) => Promise<void> }) {
  const [supabase] = useState(() => createClient());
  const say = useToaster();

  const [messageFilter, setMessageFilter] = useState<'open' | 'resolved' | 'all' | 'unread'>('open');
  const [replyText, setReplyText] = useState<Record<string, string>>({});
  const [sendingReply, setSendingReply] = useState<string | null>(null);

  const handleSendReply = async (messageId: string) => {
    if (!replyText[messageId]?.trim()) return;
    setSendingReply(messageId);

    const { error } = await supabase
      .from('help_messages')
      .update({
        reply: replyText[messageId],
        replied_at: new Date().toISOString(),
        status: 'resolved',
      })
      .eq('id', messageId);
    if (error) { setSendingReply(null); say('error', `Could not send reply: ${error.message}`); return; }

    setHelpMessages((prev) =>
      prev.map((message) =>
        message.id === messageId
          ? { ...message, reply: replyText[messageId], status: 'resolved' }
          : message,
      ),
    );

    setReplyText((prev) => ({ ...prev, [messageId]: '' }));
    void logAdminActivity('Resolved help message', { message_id: messageId });
    setSendingReply(null);
  };

  const updateHelpMessage = async (message: HelpMessage, changes: Partial<HelpMessage>) => {
    const { error } = await supabase.from('help_messages').update(changes).eq('id', message.id);
    if (error) { say('error', `Could not update message: ${error.message}`); return; }
    setHelpMessages((current) => current.map((row) => row.id === message.id ? { ...row, ...changes } : row));
    if ('is_urgent' in changes) void logAdminActivity(changes.is_urgent ? 'Marked help message urgent' : 'Cleared help message urgency', { message_id: message.id });
    if ('admin_read_at' in changes) void logAdminActivity(changes.admin_read_at ? 'Read help message' : 'Marked help message unread', { message_id: message.id });
  };

  const urgentMessages = helpMessages.filter((message) => message.is_urgent && message.status !== 'resolved').length;

  return (
    <div className="rounded-3xl border border-zinc-800 bg-zinc-900/80 p-5">
      <div className="mb-5 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h2 className="text-xl font-semibold text-white">
            Help Messages
          </h2>
          <p className="text-sm text-zinc-400">
            {openMessages} open · {unreadMessages} unread · {urgentMessages} urgent
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          {(['open', 'unread', 'resolved', 'all'] as const).map((filter) => <button key={filter} type="button" onClick={() => setMessageFilter(filter)} className={`rounded-lg px-3 py-2 text-xs font-semibold capitalize ${messageFilter === filter ? 'bg-yellow-400 text-zinc-950' : 'border border-zinc-700 text-zinc-300 hover:bg-zinc-800'}`}>{filter}</button>)}
        </div>
      </div>

      {helpMessages.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-zinc-700 bg-zinc-950/60 p-8 text-center text-zinc-400">
          <IconTile name="chat" className="mx-auto" />
          <p className="mt-3 text-lg text-white">No messages yet</p>
        </div>
      ) : (
        <div className="space-y-4">
          {helpMessages.filter((message) => messageFilter === 'all' || (messageFilter === 'open' && message.status !== 'resolved') || (messageFilter === 'resolved' && message.status === 'resolved') || (messageFilter === 'unread' && !message.admin_read_at)).map((message) => (
            <div
              key={message.id}
              className="rounded-2xl border border-zinc-800 bg-zinc-950/70 p-4"
            >
              <div className="mb-3 flex items-center justify-between gap-3">
                <div>
                  <p className="font-semibold text-white">
                    {message.profiles?.full_name || 'Student'}
                  </p>
                  <p className="text-xs text-zinc-400">
                    {message.profiles?.email || 'Unknown email'}
                  </p>
                </div>
                <span
                  className={`rounded-full px-2 py-1 text-[10px] font-medium ${
                    message.status === 'resolved'
                      ? 'bg-emerald-500/15 text-emerald-300'
                      : 'bg-yellow-500/15 text-yellow-300'
                  }`}
                >
                  {message.status}
                </span>
              </div>

              <div className="mb-3 flex flex-wrap gap-2">
                <button type="button" onClick={() => void updateHelpMessage(message, { is_urgent: !message.is_urgent })} className={`rounded-lg border px-2.5 py-1.5 text-xs font-semibold ${message.is_urgent ? 'border-red-500/40 bg-red-500/10 text-red-200' : 'border-zinc-700 text-zinc-300'}`}>{message.is_urgent ? 'Urgent' : 'Mark urgent'}</button>
                <button type="button" onClick={() => void updateHelpMessage(message, { admin_read_at: message.admin_read_at ? null : new Date().toISOString() })} className="rounded-lg border border-zinc-700 px-2.5 py-1.5 text-xs text-zinc-300">{message.admin_read_at ? 'Mark unread' : 'Mark read'}</button>
                <button type="button" onClick={() => void updateHelpMessage(message, { status: message.status === 'resolved' ? 'open' : 'resolved' })} className="rounded-lg border border-zinc-700 px-2.5 py-1.5 text-xs text-zinc-300">{message.status === 'resolved' ? 'Reopen' : 'Resolve'}</button>
              </div>

              <p className="mb-3 rounded-xl bg-zinc-900 px-3 py-3 text-sm text-zinc-200">
                {message.message}
              </p>

              {message.reply && (
                <div className="mb-3 rounded-xl border border-zinc-800 bg-zinc-900 px-3 py-3 text-sm text-zinc-300">
                  <p className="mb-1 text-xs uppercase tracking-[0.2em] text-zinc-500">
                    Your reply
                  </p>
                  {message.reply}
                </div>
              )}

              {message.status !== 'resolved' && (
                <div className="flex gap-2">
                  <input aria-label="Reply"
                    value={replyText[message.id] ?? ''}
                    onChange={(event) =>
                      setReplyText((prev) => ({
                        ...prev,
                        [message.id]: event.target.value,
                      }))
                    }
                    placeholder="Type your reply..."
                    className="flex-1 rounded-xl border border-zinc-700 bg-zinc-800 px-3 py-2.5 text-sm text-white placeholder:text-zinc-500 outline-none focus:border-yellow-400"
                  />
                  <button
                    type="button"
                    onClick={() => handleSendReply(message.id)}
                    disabled={sendingReply === message.id}
                    className="rounded-xl bg-[#e8bb40] px-4 py-2.5 text-sm font-bold text-black transition hover:bg-[#f1cf6c] disabled:opacity-60"
                  >
                    {sendingReply === message.id ? '...' : 'Reply'}
                  </button>
                </div>
              )}
            </div>
          ))}
        </div>
      )}
      {helpMessages.filter((message) => messageFilter === 'all' || (messageFilter === 'open' && message.status !== 'resolved') || (messageFilter === 'resolved' && message.status === 'resolved') || (messageFilter === 'unread' && !message.admin_read_at)).length === 0 && helpMessages.length > 0 && <p className="rounded-xl border border-dashed border-zinc-700 p-6 text-center text-sm text-zinc-400">No messages in this view.</p>}
    </div>
  );
}
