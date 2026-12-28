import { useState, useEffect } from 'react';
import { CheckCircle, Lock, FileText, Link as LinkIcon, Image, ThumbsUp, ThumbsDown, X } from 'lucide-react';
import toast from 'react-hot-toast';
import { api } from '../../lib/api';
import LinkifiedText from '../common/LinkifiedText';

interface ChallengeFile {
  id: string;
  file_type: 'file' | 'url' | 'image';
  label: string;
  external_url?: string;
}

interface Challenge {
  id: string;
  title: string;
  description: string;
  points: number;
  difficulty: 'easy' | 'medium' | 'hard';
  category_name: string;
  max_attempts: number | null;
  files: ChallengeFile[];
  solved?: boolean;
}

interface Props {
  challenge: Challenge;
  onClose: () => void;
  onSolved: (challengeId: string, points: number) => void;
  attemptCount?: number;
}

export default function ChallengeModal({ challenge, onClose, onSolved, attemptCount = 0 }: Props) {
  const [flagValue, setFlagValue] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; message: string } | null>(null);
  const [reaction, setReaction] = useState<'like' | 'dislike' | null>(null);
  const [localAttempts, setLocalAttempts] = useState(attemptCount);
  const [isSolved, setIsSolved] = useState(!!challenge.solved);

  // Close on Escape
  useEffect(() => {
    const handler = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); };
    window.addEventListener('keydown', handler);
    return () => window.removeEventListener('keydown', handler);
  }, [onClose]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!flagValue.trim() || submitting || isSolved) return;

    setSubmitting(true);
    setFeedback(null);

    try {
      const res = await api.post('/api/submissions', {
        challenge_id: challenge.id,
        value: flagValue,
      });

      if (res.data.correct) {
        setIsSolved(true);
        setFeedback({ type: 'success', message: `Correct! +${res.data.points_awarded} pts` });
        onSolved(challenge.id, res.data.points_awarded);
        toast.success(`Flag accepted! +${res.data.points_awarded} points`, { icon: '🚩' });
      } else {
        setFeedback({ type: 'error', message: 'Incorrect flag. Try again.' });
        setLocalAttempts(prev => prev + 1);
        setFlagValue('');
      }
    } catch (err: any) {
      const status = err.response?.status;
      const msg = err.response?.data?.error ?? 'Submission failed';
      if (status === 409) {
        setIsSolved(true);
        setFeedback({ type: 'success', message: 'You have already solved this challenge!' });
        onSolved(challenge.id, challenge.points);
        toast.success('Challenge is already solved!', { icon: '✓' });
        return;
      }
      if (status === 429) {
        setFeedback({ type: 'error', message: 'Slow down — wait before submitting again.' });
      } else {
        setFeedback({ type: 'error', message: msg });
      }
    } finally {
      setSubmitting(false);
    }
  };

  const handleReaction = async (r: 'like' | 'dislike') => {
    try {
      await api.post('/api/challenge-reactions', { challenge_id: challenge.id, reaction: r });
      setReaction(r);
    } catch {
      toast.error('Failed to save reaction');
    }
  };

  const handleFileDownload = async (file: ChallengeFile) => {
    if (file.file_type === 'url' && file.external_url) {
      const trimmed = file.external_url.trim();
      if (!/^https?:\/\//i.test(trimmed)) {
        toast.error('Invalid link target');
        return;
      }
      window.open(trimmed, '_blank', 'noopener,noreferrer');
      return;
    }
    try {
      const res = await api.get(`/api/challenges/${challenge.id}/file/${file.id}`);
      const downloadUrl = (res.data?.url || '').trim();
      if (!/^https?:\/\//i.test(downloadUrl)) {
        toast.error('Invalid download link format');
        return;
      }
      window.open(downloadUrl, '_blank', 'noopener,noreferrer');
    } catch {
      toast.error('Failed to get download link');
    }
  };

  const attemptsLeft = challenge.max_attempts != null
    ? challenge.max_attempts - localAttempts
    : null;

  return (
    <div className="modal-overlay" onClick={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <div className="modal card--cyber" style={{ maxWidth: 660 }}>
        <button className="modal__close" onClick={onClose} aria-label="Close" id="modal-close-btn">
          <X size={18} />
        </button>

        {/* Header */}
        <div style={{ marginBottom: 'var(--space-6)' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 'var(--space-3)', marginBottom: 'var(--space-3)', flexWrap: 'wrap' }}>
            <span className={`badge badge--${challenge.difficulty}`}>{challenge.difficulty}</span>
            <span className="badge badge--cyan">{challenge.category_name}</span>
            {isSolved && (
              <span className="solved-badge">
                <CheckCircle size={15} /> SOLVED
              </span>
            )}
          </div>
          <h2 style={{ fontFamily: 'var(--font-heading)', fontSize: '1.45rem', color: '#fff', letterSpacing: '-0.02em', margin: '4px 0' }}>
            {challenge.title}
          </h2>
          <div style={{
            fontSize: '1.8rem',
            fontFamily: 'var(--font-heading)',
            fontWeight: 700,
            color: '#ffffff',
            marginTop: '4px',
          }}>
            {challenge.points} <span style={{ fontSize: '0.9rem', color: 'var(--color-text-muted)' }}>PTS</span>
          </div>
        </div>

        {/* Description */}
        <div style={{
          background: 'rgba(8, 8, 16, 0.75)',
          border: '1px solid rgba(255, 255, 255, 0.08)',
          borderRadius: 'var(--radius-md)',
          padding: 'var(--space-5)',
          marginBottom: 'var(--space-5)',
          color: 'var(--color-text-primary)',
          lineHeight: 1.75,
          fontSize: '0.92rem',
          whiteSpace: 'pre-wrap',
          wordBreak: 'break-word',
          overflowWrap: 'anywhere',
          maxWidth: '100%',
          boxShadow: 'inset 0 2px 4px rgba(0, 0, 0, 0.5)',
        }}>
          <LinkifiedText text={challenge.description || 'No description provided.'} />
        </div>

        {/* Files */}
        {challenge.files?.length > 0 && (
          <div style={{ marginBottom: 'var(--space-6)' }}>
            <div className="form-label" style={{ marginBottom: 'var(--space-3)' }}>Mission Artifacts</div>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 'var(--space-2)' }}>
              {challenge.files.map(file => (
                <button
                  key={file.id}
                  id={`file-dl-${file.id}`}
                  className="btn btn--ghost"
                  onClick={() => handleFileDownload(file)}
                  style={{ justifyContent: 'flex-start', padding: '10px 16px', background: 'rgba(255,255,255,0.03)' }}
                >
                  {file.file_type === 'url' ? <LinkIcon size={15} color="var(--color-cyan)" /> :
                   file.file_type === 'image' ? <Image size={15} color="var(--color-purple-light)" /> :
                   <FileText size={15} color="var(--color-neon)" />}
                  <span style={{ marginLeft: '4px' }}>{file.label || file.file_type}</span>
                </button>
              ))}
            </div>
          </div>
        )}

        {/* Flag submission */}
        {!isSolved ? (
          <form onSubmit={handleSubmit} style={{ marginBottom: 'var(--space-4)' }}>
            <div className="form-group" style={{ marginBottom: 'var(--space-3)' }}>
              <label className="form-label" htmlFor={`flag-input-${challenge.id}`}>
                Authorize Flag
              </label>
              <div className="flag-input-wrapper">
                <input
                  id={`flag-input-${challenge.id}`}
                  type="text"
                  className="form-input"
                  placeholder="OWASP{flag_goes_here}"
                  value={flagValue}
                  onChange={e => setFlagValue(e.target.value)}
                  autoComplete="off"
                  autoCorrect="off"
                  autoCapitalize="off"
                  spellCheck={false}
                  disabled={submitting || attemptsLeft === 0}
                />
                <button
                  id={`flag-submit-${challenge.id}`}
                  type="submit"
                  className="flag-submit-btn"
                  disabled={!flagValue.trim() || submitting || attemptsLeft === 0}
                >
                  {submitting ? 'CHECKING...' : 'SUBMIT'}
                </button>
              </div>
            </div>

            {attemptsLeft !== null && (
              <p style={{ fontSize: '0.75rem', color: attemptsLeft <= 2 ? 'var(--color-red)' : 'var(--color-text-muted)', fontFamily: 'var(--font-mono)', marginBottom: 'var(--space-3)' }}>
                {attemptsLeft === 0 ? '⚠ No attempts remaining for this target' : `${attemptsLeft} attempt${attemptsLeft !== 1 ? 's' : ''} remaining`}
              </p>
            )}

            {feedback && (
              <div className={`alert ${feedback.type === 'success' ? 'alert--success' : 'alert--error'}`}
                style={{ marginTop: 'var(--space-3)' }}>
                {feedback.type === 'success' ? <CheckCircle size={16} /> : <Lock size={16} />}
                <span>{feedback.message}</span>
              </div>
            )}
          </form>
        ) : (
          <div className="alert alert--success" style={{ marginBottom: 'var(--space-4)' }}>
            <CheckCircle size={18} />
            <span>Target compromised! Points awarded to your score.</span>
          </div>
        )}

        {/* Reactions */}
        <div className="divider" style={{ margin: 'var(--space-5) 0' }} />
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 'var(--space-3)' }}>
          <div style={{ display: 'flex', gap: 'var(--space-2)' }}>
            <button
              className={`btn btn--sm ${reaction === 'like' ? 'btn--outline' : 'btn--ghost'}`}
              onClick={() => handleReaction('like')}
              id={`reaction-like-${challenge.id}`}
            >
              <ThumbsUp size={13} /> {reaction === 'like' ? 'Voted' : 'Like'}
            </button>
            <button
              className={`btn btn--sm ${reaction === 'dislike' ? 'btn--danger' : 'btn--ghost'}`}
              onClick={() => handleReaction('dislike')}
              id={`reaction-dislike-${challenge.id}`}
            >
              <ThumbsDown size={13} /> Dislike
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
