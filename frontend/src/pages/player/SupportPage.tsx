import { useState, useEffect, useMemo } from 'react';
import { MessageSquare, Send, ChevronDown, ChevronUp, Plus, ShieldAlert, LifeBuoy } from 'lucide-react';
import toast from 'react-hot-toast';
import { api } from '../../lib/api';
import { useAuthStore } from '../../store/authStore';
import Navbar from '../../components/player/Navbar';
import { safeFormatDistanceToNow } from '../../lib/dateUtils';
import { supabase } from '../../lib/supabase';

interface TicketReply {
  id: string;
  sender_type: 'player' | 'admin';
  message: string;
  created_at: string;
}

interface Ticket {
  id: string;
  subject: string;
  message: string;
  status: 'open' | 'in_progress' | 'closed';
  created_at: string;
  resolved_at: string | null;
  ticket_replies: TicketReply[];
}

export default function SupportPage() {
  const { eventId, playerId } = useAuthStore();
  const [tickets, setTickets] = useState<Ticket[]>([]);
  const [loading, setLoading] = useState(true);
  const [expandedTicket, setExpandedTicket] = useState<string | null>(null);
  const [showNewForm, setShowNewForm] = useState(false);
  const [filter, setFilter] = useState<'all' | 'active' | 'closed'>('all');
  const [replyText, setReplyText] = useState<Record<string, string>>({});
  const [newTicket, setNewTicket] = useState({ subject: '', message: '' });
  const [submitting, setSubmitting] = useState(false);
  const [replying, setReplying] = useState<Record<string, boolean>>({});

  const fetchTickets = async () => {
    try {
      const res = await api.get('/api/support/tickets');
      setTickets(res.data || []);
    } catch {
      /* ignore */
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchTickets();

    // Subscribe to realtime updates for tickets
    let channel: any = null;
    if (playerId) {
      channel = supabase
        .channel(`support_tickets:${playerId}`)
        .on(
          'postgres_changes',
          { event: '*', schema: 'public', table: 'support_tickets', filter: `player_id=eq.${playerId}` },
          () => {
            fetchTickets();
          }
        )
        .subscribe();
    }

    return () => {
      if (channel) supabase.removeChannel(channel);
    };
  }, [playerId]);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newTicket.subject.trim() || !newTicket.message.trim()) return;
    setSubmitting(true);
    try {
      await api.post('/api/support/tickets', {
        event_id: eventId,
        subject: newTicket.subject.trim(),
        message: newTicket.message.trim(),
      });
      toast.success('Support ticket dispatched to operations control');
      setNewTicket({ subject: '', message: '' });
      setShowNewForm(false);
      await fetchTickets();
    } catch (err: any) {
      toast.error(err.response?.data?.error ?? 'Failed to submit ticket');
    } finally {
      setSubmitting(false);
    }
  };

  const handleReply = async (ticketId: string) => {
    const msg = replyText[ticketId]?.trim();
    if (!msg) return;
    setReplying(prev => ({ ...prev, [ticketId]: true }));
    try {
      await api.post(`/api/support/tickets/${ticketId}/reply`, { message: msg });
      toast.success('Reply transmitted');
      setReplyText(prev => ({ ...prev, [ticketId]: '' }));
      await fetchTickets();
    } catch (err: any) {
      toast.error(err.response?.data?.error ?? 'Failed to send reply');
    } finally {
      setReplying(prev => ({ ...prev, [ticketId]: false }));
    }
  };

  const openCount = useMemo(() => tickets.filter(t => t.status !== 'closed').length, [tickets]);
  const closedCount = useMemo(() => tickets.filter(t => t.status === 'closed').length, [tickets]);

  const filteredTickets = useMemo(() => {
    if (filter === 'active') return tickets.filter(t => t.status !== 'closed');
    if (filter === 'closed') return tickets.filter(t => t.status === 'closed');
    return tickets;
  }, [tickets, filter]);

  return (
    <div style={{ minHeight: '100vh', position: 'relative' }}>
      <Navbar />

      <div className="container" style={{ paddingTop: 'var(--space-8)', paddingBottom: 'var(--space-12)' }}>
        {/* Section Header */}
        <div style={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', flexWrap: 'wrap', gap: 'var(--space-4)', marginBottom: 'var(--space-8)' }}>
          <div>

            <h1 style={{ fontSize: 'clamp(1.75rem, 3.5vw, 2.3rem)', color: '#fff', margin: 0 }}>
              Support <span style={{ color: 'var(--color-neon)' }}>Desk</span>
            </h1>
          </div>

          <button
            className="btn btn--light-green"
            style={{
              minWidth: '160px',
              height: '42px',
              display: 'inline-flex',
              alignItems: 'center',
              justifyContent: 'center',
              gap: '8px',
            }}
            onClick={() => setShowNewForm(!showNewForm)}
          >
            <Plus size={15} /> {showNewForm ? 'Close Form' : 'New Ticket'}
          </button>
        </div>

        {/* 4 Clean Metric Stat Cards (Matching Dashboard aesthetic) */}
        <div className="stats-grid" style={{ marginBottom: 'var(--space-8)' }}>
          <div className="stat-card" id="stat-support-total">
            <div className="stat-card__label" style={{ marginBottom: '6px' }}>Total Tickets</div>
            <div className="stat-card__value" style={{ color: '#ffffff' }}>{tickets.length}</div>
           
          </div>

          <div className="stat-card" id="stat-support-active">
            <div className="stat-card__label" style={{ marginBottom: '6px' }}>Active Dispatches</div>
            <div className="stat-card__value" style={{ color: '#ffffff' }}>{openCount}</div>
            
          </div>

          <div className="stat-card" id="stat-support-resolved">
            <div className="stat-card__label" style={{ marginBottom: '6px' }}>Resolved</div>
            <div className="stat-card__value" style={{ color: '#ffffff' }}>{closedCount}</div>
            
          </div>

          <div className="stat-card" id="stat-support-status">
            <div className="stat-card__label" style={{ marginBottom: '6px' }}>Channel Status</div>
            <div className="stat-card__value" style={{ color: '#ffffff', fontSize: '1.6rem', letterSpacing: '0.05em' }}>ONLINE</div>
            
          </div>
        </div>

        {/* New Support Ticket Form */}
        {showNewForm && (
          <div className="card" style={{ marginBottom: 'var(--space-8)', borderColor: 'rgba(0, 255, 102, 0.35)' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '8px', marginBottom: 'var(--space-4)' }}>
              <LifeBuoy size={18} color="var(--color-neon)" />
              <h2 style={{ fontSize: '1.15rem', color: '#fff', margin: 0 }}>Create Support Dispatch</h2>
            </div>
            <form onSubmit={handleCreate} style={{ display: 'flex', flexDirection: 'column', gap: 'var(--space-4)' }}>
              <div className="form-group">
                <label className="form-label" style={{ color: 'var(--color-text-secondary)', fontSize: '0.8rem' }}>Subject</label>
                <input
                  type="text"
                  className="form-input"
                  placeholder="Brief operational summary of your issue..."
                  value={newTicket.subject}
                  onChange={e => setNewTicket(p => ({ ...p, subject: e.target.value }))}
                  required
                />
              </div>
              <div className="form-group">
                <label className="form-label" style={{ color: 'var(--color-text-secondary)', fontSize: '0.8rem' }}>Message</label>
                <textarea
                  className="form-textarea"
                  placeholder="Describe the operational anomaly or question in detail..."
                  value={newTicket.message}
                  onChange={e => setNewTicket(p => ({ ...p, message: e.target.value }))}
                  required
                  rows={5}
                />
              </div>
              <div style={{ display: 'flex', gap: 'var(--space-3)' }}>
                <button
                  type="submit"
                  className={`btn btn--light-green ${submitting ? 'btn--loading' : ''}`}
                  disabled={submitting}
                  style={{ minWidth: '160px', height: '40px' }}
                >
                  {!submitting && <Send size={14} />}
                  Transmit Ticket
                </button>
                <button
                  type="button"
                  className="btn btn--ghost"
                  style={{ height: '40px' }}
                  onClick={() => setShowNewForm(false)}
                >
                  Cancel
                </button>
              </div>
            </form>
          </div>
        )}

        {/* Filter Tabs Header */}
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: '12px', marginBottom: 'var(--space-5)' }}>
          <div style={{ display: 'flex', gap: '8px' }}>
            <button
              onClick={() => setFilter('all')}
              style={{
                padding: '6px 14px',
                borderRadius: 'var(--radius-sm)',
                fontSize: '0.78rem',
                fontFamily: 'var(--font-mono)',
                cursor: 'pointer',
                background: filter === 'all' ? 'rgba(255, 255, 255, 0.08)' : 'transparent',
                border: filter === 'all' ? '1px solid rgba(255, 255, 255, 0.3)' : '1px solid transparent',
                color: filter === 'all' ? '#fff' : 'var(--color-text-muted)',
                transition: 'all 0.15s ease',
              }}
            >
              All ({tickets.length})
            </button>
            <button
              onClick={() => setFilter('active')}
              style={{
                padding: '6px 14px',
                borderRadius: 'var(--radius-sm)',
                fontSize: '0.78rem',
                fontFamily: 'var(--font-mono)',
                cursor: 'pointer',
                background: filter === 'active' ? 'rgba(0, 255, 102, 0.08)' : 'transparent',
                border: filter === 'active' ? '1px solid rgba(0, 255, 102, 0.35)' : '1px solid transparent',
                color: filter === 'active' ? '#00ff66' : 'var(--color-text-muted)',
                transition: 'all 0.15s ease',
              }}
            >
              Active ({openCount})
            </button>
            <button
              onClick={() => setFilter('closed')}
              style={{
                padding: '6px 14px',
                borderRadius: 'var(--radius-sm)',
                fontSize: '0.78rem',
                fontFamily: 'var(--font-mono)',
                cursor: 'pointer',
                background: filter === 'closed' ? 'rgba(255, 255, 255, 0.08)' : 'transparent',
                border: filter === 'closed' ? '1px solid rgba(255, 255, 255, 0.3)' : '1px solid transparent',
                color: filter === 'closed' ? '#fff' : 'var(--color-text-muted)',
                transition: 'all 0.15s ease',
              }}
            >
              Resolved ({closedCount})
            </button>
          </div>

          <div style={{ fontSize: '0.75rem', color: 'var(--color-text-muted)', fontFamily: 'var(--font-mono)' }}>
            Showing {filteredTickets.length} {filteredTickets.length === 1 ? 'ticket' : 'tickets'}
          </div>
        </div>

        {/* Ticket list */}
        {loading ? (
          <div className="empty-state">
            <div className="terminal-loader">INITIALIZING SUPPORT STREAM...</div>
          </div>
        ) : filteredTickets.length === 0 ? (
          <div className="empty-state" style={{ padding: 'var(--space-12)' }}>
            <MessageSquare size={44} color="var(--color-text-muted)" style={{ marginBottom: '14px' }} />
            <p style={{ color: '#ffffff', fontWeight: 600, fontSize: '0.95rem' }}>No support tickets found</p>
            <p style={{ fontSize: '0.78rem', color: 'var(--color-text-muted)', marginTop: '4px' }}>
              {filter === 'active' ? 'No open dispatches pending resolution.' : 'Need assistance? Open a Ticket'}
            </p>
            {!showNewForm && (
              <button
                className="btn btn--light-green"
                style={{ marginTop: '16px' }}
                onClick={() => setShowNewForm(true)}
              >
                <Plus size={14} /> Open Support Ticket
              </button>
            )}
          </div>
        ) : (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 'var(--space-4)' }}>
            {filteredTickets.map(ticket => {
              const isExpanded = expandedTicket === ticket.id;
              const isClosed = ticket.status === 'closed';

              return (
                <div
                  key={ticket.id}
                  className="card"
                  style={{
                    borderColor: isExpanded ? 'rgba(0, 255, 102, 0.35)' : 'var(--color-border)',
                    transition: 'all 0.2s ease',
                  }}
                >
                  {/* Ticket Header Row */}
                  <div
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      cursor: 'pointer',
                      userSelect: 'none',
                    }}
                    onClick={() => setExpandedTicket(isExpanded ? null : ticket.id)}
                  >
                    <div style={{ display: 'flex', alignItems: 'center', gap: '14px', minWidth: 0 }}>
                      {/* Status Badge */}
                      {ticket.status === 'open' ? (
                        <span className="badge badge--easy">OPEN</span>
                      ) : ticket.status === 'in_progress' ? (
                        <span className="badge badge--medium">IN PROGRESS</span>
                      ) : (
                        <span className="badge badge--ghost">CLOSED</span>
                      )}

                      <div style={{ minWidth: 0 }}>
                        <div
                          style={{
                            fontFamily: 'var(--font-heading)',
                            fontSize: '1rem',
                            fontWeight: 600,
                            color: '#ffffff',
                            whiteSpace: 'nowrap',
                            overflow: 'hidden',
                            textOverflow: 'ellipsis',
                          }}
                        >
                          {ticket.subject}
                        </div>
                        <div
                          style={{
                            fontSize: '0.72rem',
                            color: 'var(--color-text-muted)',
                            fontFamily: 'var(--font-mono)',
                            marginTop: '2px',
                          }}
                        >
                          {safeFormatDistanceToNow(ticket.created_at, { addSuffix: true })} · {(ticket.ticket_replies || []).length} {(ticket.ticket_replies || []).length === 1 ? 'reply' : 'replies'}
                        </div>
                      </div>
                    </div>

                    <div
                      style={{
                        color: 'var(--color-text-muted)',
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        marginLeft: '12px',
                      }}
                    >
                      {isExpanded ? <ChevronUp size={18} /> : <ChevronDown size={18} />}
                    </div>
                  </div>

                  {/* Expanded Thread View */}
                  {isExpanded && (
                    <div style={{ marginTop: 'var(--space-5)' }}>
                      <div style={{ height: '1px', background: 'rgba(255, 255, 255, 0.07)', marginBottom: 'var(--space-4)' }} />

                      {/* Original Player Query */}
                      <div
                        style={{
                          padding: '14px 16px',
                          background: 'rgba(255, 255, 255, 0.02)',
                          borderRadius: 'var(--radius-sm)',
                          marginBottom: 'var(--space-3)',
                          border: '1px solid rgba(255, 255, 255, 0.06)',
                          borderLeft: '3px solid var(--color-neon)',
                        }}
                      >
                        <div
                          style={{
                            fontSize: '0.68rem',
                            color: 'var(--color-neon)',
                            fontFamily: 'var(--font-mono)',
                            fontWeight: 700,
                            letterSpacing: '0.08em',
                            marginBottom: '6px',
                          }}
                        >
                          YOUR TRANSMISSION · {safeFormatDistanceToNow(ticket.created_at, { addSuffix: true })}
                        </div>
                        <p style={{ color: '#ffffff', fontSize: '0.88rem', lineHeight: 1.6, whiteSpace: 'pre-wrap', margin: 0 }}>
                          {ticket.message}
                        </p>
                      </div>

                      {/* Replies List */}
                      {(ticket.ticket_replies || []).map(reply => {
                        const isAdmin = reply.sender_type === 'admin';

                        return (
                          <div
                            key={reply.id}
                            style={{
                              padding: '14px 16px',
                              borderRadius: 'var(--radius-sm)',
                              marginBottom: 'var(--space-3)',
                              background: isAdmin ? 'rgba(0, 229, 255, 0.03)' : 'rgba(255, 255, 255, 0.02)',
                              border: isAdmin ? '1px solid rgba(0, 229, 255, 0.15)' : '1px solid rgba(255, 255, 255, 0.06)',
                              borderLeft: isAdmin ? '3px solid var(--color-cyan)' : '3px solid rgba(255, 255, 255, 0.25)',
                            }}
                          >
                            <div
                              style={{
                                display: 'flex',
                                alignItems: 'center',
                                gap: '6px',
                                fontSize: '0.68rem',
                                color: isAdmin ? 'var(--color-cyan)' : 'var(--color-text-muted)',
                                fontFamily: 'var(--font-mono)',
                                fontWeight: 700,
                                letterSpacing: '0.08em',
                                marginBottom: '6px',
                              }}
                            >
                              {isAdmin ? (
                                <>
                                  <ShieldAlert size={12} />
                                  <span>OPERATIONS CONTROL (ADMIN) · {safeFormatDistanceToNow(reply.created_at, { addSuffix: true })}</span>
                                </>
                              ) : (
                                <span>YOU (OPERATIVE) · {safeFormatDistanceToNow(reply.created_at, { addSuffix: true })}</span>
                              )}
                            </div>
                            <p style={{ color: '#ffffff', fontSize: '0.88rem', lineHeight: 1.6, whiteSpace: 'pre-wrap', margin: 0 }}>
                              {reply.message}
                            </p>
                          </div>
                        );
                      })}

                      {/* Reply Input Form */}
                      {!isClosed ? (
                        <div style={{ display: 'flex', gap: 'var(--space-3)', marginTop: 'var(--space-4)' }}>
                          <input
                            type="text"
                            className="form-input"
                            placeholder="Type transmission reply..."
                            value={replyText[ticket.id] ?? ''}
                            onChange={e => setReplyText(prev => ({ ...prev, [ticket.id]: e.target.value }))}
                            onKeyDown={e => e.key === 'Enter' && handleReply(ticket.id)}
                            disabled={replying[ticket.id]}
                            style={{ height: '40px' }}
                          />
                          <button
                            className="btn btn--light-green"
                            style={{ height: '40px', padding: '0 18px', minWidth: '100px' }}
                            onClick={() => handleReply(ticket.id)}
                            disabled={replying[ticket.id]}
                          >
                            <Send size={14} /> Send
                          </button>
                        </div>
                      ) : (
                        <div
                          style={{
                            marginTop: 'var(--space-3)',
                            padding: '10px 14px',
                            background: 'rgba(255, 255, 255, 0.02)',
                            borderRadius: 'var(--radius-sm)',
                            border: '1px solid rgba(255, 255, 255, 0.05)',
                            fontSize: '0.76rem',
                            color: 'var(--color-text-muted)',
                            fontFamily: 'var(--font-mono)',
                            textAlign: 'center',
                          }}
                        >
                          This comm-link has been closed and archived by operations control.
                        </div>
                      )}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
