import { useState, useEffect } from 'react';
import { Send, ChevronDown, ChevronUp, Check } from 'lucide-react';
import toast from 'react-hot-toast';
import { adminApi } from '../../lib/api';
import AdminSidebar from '../../components/admin/AdminSidebar';
import { safeFormatDistanceToNow } from '../../lib/dateUtils';

interface Ticket {
  id: string;
  subject: string;
  message: string;
  status: 'open' | 'in_progress' | 'closed';
  created_at: string;
  players: { name: string; email: string } | null;
  ticket_replies: Array<{ id: string; sender_type: string; message: string; created_at: string }>;
}

export default function SupportInbox() {
  const [tickets, setTickets] = useState<Ticket[]>([]);
  const [loading, setLoading] = useState(true);
  const [statusFilter, setStatusFilter] = useState('open');
  const [expandedTicket, setExpandedTicket] = useState<string | null>(null);
  const [replyText, setReplyText] = useState<Record<string, string>>({});

  const fetchTickets = async () => {
    setLoading(true);
    try {
      const res = await adminApi.get(`/api/admin/support/tickets?status=${statusFilter}`);
      setTickets(res.data);
    } catch {
      toast.error('Failed to load support tickets');
    } finally { setLoading(false); }
  };

  useEffect(() => { fetchTickets(); }, [statusFilter]);

  const sendReply = async (ticketId: string) => {
    const msg = replyText[ticketId]?.trim();
    if (!msg) return;
    try {
      await adminApi.post(`/api/admin/support/tickets/${ticketId}/reply`, { message: msg });
      setReplyText(prev => ({ ...prev, [ticketId]: '' }));
      toast.success('Reply sent');
      fetchTickets();
    } catch { toast.error('Failed to send reply'); }
  };

  const closeTicket = async (ticketId: string) => {
    try {
      await adminApi.patch(`/api/admin/support/tickets/${ticketId}`, { status: 'closed' });
      toast.success('Ticket closed');
      fetchTickets();
    } catch {
      toast.error('Failed to close ticket');
    }
  };

  const statusBadges: Record<string, string> = {
    open: 'badge--green',
    in_progress: 'badge--amber',
    closed: 'badge--ghost',
  };

  return (
    <div className="admin-layout">
      <AdminSidebar />
      <main className="admin-content">
        {/* Header */}
        <div style={{
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'flex-start',
          marginBottom: 'var(--space-6)',
          paddingBottom: 'var(--space-4)',
          borderBottom: '1px solid var(--color-border)',
        }}>
          <div>
            <h1 style={{ fontSize: '1.5rem', fontWeight: 700, color: '#ffffff', margin: 0 }}>
              Support Tickets
            </h1>
            <p style={{ fontSize: '0.85rem', color: 'var(--color-text-muted)', marginTop: '4px' }}>
              Manage player inquiries and support ticket responses.
            </p>
          </div>
          <div style={{ display: 'flex', gap: 'var(--space-2)' }}>
            {['open', 'in_progress', 'closed'].map(s => (
              <button
                key={s}
                className={`btn btn--xs ${statusFilter === s ? 'btn--primary' : 'btn--ghost'}`}
                onClick={() => setStatusFilter(s)}
              >
                {s.replace('_', ' ').replace(/\b\w/g, l => l.toUpperCase())}
              </button>
            ))}
          </div>
        </div>

        {loading ? (
          <div className="empty-state"><p>Loading support tickets...</p></div>
        ) : tickets.length === 0 ? (
          <div className="empty-state"><p>No {statusFilter.replace('_', ' ')} support tickets found.</p></div>
        ) : (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 'var(--space-4)' }}>
            {tickets.map(ticket => (
              <div key={ticket.id} className="card">
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', cursor: 'pointer' }}
                  onClick={() => setExpandedTicket(expandedTicket === ticket.id ? null : ticket.id)}>
                  <div>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
                      <span className={`badge ${statusBadges[ticket.status] || ''}`}>{ticket.status.replace('_', ' ')}</span>
                      <span style={{ fontWeight: 600, color: '#ffffff', fontSize: '0.92rem' }}>{ticket.subject}</span>
                    </div>
                    <div style={{ fontSize: '0.78rem', color: 'var(--color-text-muted)', marginTop: '4px' }}>
                      {ticket.players?.name ?? 'Unknown Player'} ({ticket.players?.email}) · {safeFormatDistanceToNow(ticket.created_at, { addSuffix: true })} · {ticket.ticket_replies.length} replies
                    </div>
                  </div>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                    {ticket.status !== 'closed' && (
                      <button className="btn btn--xs btn--outline"
                        onClick={e => { e.stopPropagation(); closeTicket(ticket.id); }}>
                        <Check size={13} /> Close Ticket
                      </button>
                    )}
                    {expandedTicket === ticket.id ? <ChevronUp size={16} color="var(--color-text-muted)" /> : <ChevronDown size={16} color="var(--color-text-muted)" />}
                  </div>
                </div>

                {expandedTicket === ticket.id && (
                  <div style={{ marginTop: 'var(--space-4)', paddingTop: 'var(--space-4)', borderTop: '1px solid var(--color-border)' }}>
                    <div style={{ padding: 'var(--space-4)', background: 'var(--color-bg-surface)', borderRadius: 'var(--radius-md)', marginBottom: 'var(--space-3)' }}>
                      <div style={{ fontSize: '0.75rem', color: 'var(--color-text-muted)', marginBottom: '6px', fontWeight: 600 }}>
                        {ticket.players?.name} (Original Request)
                      </div>
                      <p style={{ color: 'var(--color-text-primary)', margin: 0, whiteSpace: 'pre-wrap', fontSize: '0.88rem' }}>{ticket.message}</p>
                    </div>

                    {ticket.ticket_replies.map(reply => (
                      <div key={reply.id} style={{
                        padding: 'var(--space-4)', borderRadius: 'var(--radius-md)', marginBottom: 'var(--space-3)',
                        background: reply.sender_type === 'admin' ? 'rgba(124, 58, 237, 0.08)' : 'var(--color-bg-surface)',
                        borderLeft: `3px solid ${reply.sender_type === 'admin' ? 'var(--color-purple)' : 'var(--color-border)'}`,
                      }}>
                        <div style={{ fontSize: '0.75rem', fontWeight: 600, marginBottom: '6px', color: reply.sender_type === 'admin' ? 'var(--color-purple-light)' : 'var(--color-text-muted)' }}>
                          {reply.sender_type === 'admin' ? 'Admin Support Staff' : ticket.players?.name} · {safeFormatDistanceToNow(reply.created_at, { addSuffix: true })}
                        </div>
                        <p style={{ color: 'var(--color-text-primary)', margin: 0, whiteSpace: 'pre-wrap', fontSize: '0.88rem' }}>{reply.message}</p>
                      </div>
                    ))}

                    {ticket.status !== 'closed' && (
                      <div style={{ display: 'flex', gap: 'var(--space-2)', marginTop: 'var(--space-4)' }}>
                        <input type="text" className="form-input" placeholder="Type your reply to player..."
                          value={replyText[ticket.id] ?? ''}
                          onChange={e => setReplyText(prev => ({ ...prev, [ticket.id]: e.target.value }))}
                          onKeyDown={e => e.key === 'Enter' && sendReply(ticket.id)} />
                        <button className="btn btn--primary" onClick={() => sendReply(ticket.id)}>
                          <Send size={14} /> Send Reply
                        </button>
                      </div>
                    )}
                  </div>
                )}
              </div>
            ))}
          </div>
        )}
      </main>
    </div>
  );
}

