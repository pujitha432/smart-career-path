import { useEffect, useRef, useState } from 'react';
import { Bot, LoaderCircle, Minus, Send } from 'lucide-react';
import { api, data } from '../services/api';

const welcome = {
  role: 'assistant',
  content: 'Hi! I can help you explore Smart Career Path, plan your next learning step, or understand your saved career progress.',
};

export default function CareerChatbot() {
  const [open, setOpen] = useState(false);
  const [messages, setMessages] = useState([welcome]);
  const [draft, setDraft] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const inputRef = useRef(null);
  const messagesRef = useRef(null);

  useEffect(() => { if (open) inputRef.current?.focus(); }, [open]);
  useEffect(() => {
    if (open && messagesRef.current) messagesRef.current.scrollTo({ top: messagesRef.current.scrollHeight, behavior: 'smooth' });
  }, [messages, open, loading]);
  useEffect(() => {
    if (!open) return undefined;
    const onKeyDown = (event) => { if (event.key === 'Escape') setOpen(false); };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open]);

  async function sendMessage(event) {
    event.preventDefault();
    const message = draft.trim();
    if (!message || loading) return;
    const history = messages.filter((item) => item.role === 'user' || item.role === 'assistant').slice(-8);
    setMessages((items) => [...items, { role: 'user', content: message }]);
    setDraft('');
    setError('');
    setLoading(true);
    try {
      const response = data(await api.post('/chatbot', { message, history }));
      setMessages((items) => [...items, { role: 'assistant', content: response.message }]);
    } catch (requestError) {
      setError(requestError.response?.data?.message || 'I could not reach the assistant. Please try again.');
    } finally {
      setLoading(false);
      inputRef.current?.focus();
    }
  }

  return (
    <div className="scp-career-chat-root">
      {open && (
        <section className="scp-career-chat-panel" role="dialog" aria-modal="false" aria-labelledby="scp-chat-title">
          <header className="scp-career-chat-header">
            <span className="scp-career-chat-brand-icon" aria-hidden="true"><Bot size={21} /></span>
            <div className="scp-career-chat-heading">
              <h2 id="scp-chat-title">Career Helper</h2>
              <p>Ask about careers or what to learn next</p>
            </div>
            <button className="scp-career-chat-close" type="button" onClick={() => setOpen(false)} aria-label="Minimize chat"><Minus size={20} /></button>
          </header>

          <div ref={messagesRef} className="scp-career-chat-messages" aria-live="polite" aria-relevant="additions text">
            {messages.map((item, index) => (
              <div className={`scp-career-chat-message scp-career-chat-message-${item.role}`} key={`${item.role}-${index}`}>
                {item.role === 'assistant' && <span className="scp-career-chat-avatar" aria-hidden="true"><Bot size={14} /></span>}
                <div className="scp-career-chat-bubble">{item.content}</div>
              </div>
            ))}
            {loading && <div className="scp-career-chat-loading" role="status"><LoaderCircle size={17} className="scp-career-chat-spin" /> Thinking through your next step…</div>}
            {error && <p className="scp-career-chat-error" role="alert">{error}</p>}
          </div>

          <form className="scp-career-chat-form" onSubmit={sendMessage}>
            <label className="scp-career-chat-sr-only" htmlFor="scp-career-chat-input">Your message</label>
            <textarea id="scp-career-chat-input" ref={inputRef} value={draft} onChange={(event) => setDraft(event.target.value)} placeholder="Ask about careers or your next step…" rows={1} maxLength={1500} disabled={loading}
              onKeyDown={(event) => { if (event.key === 'Enter' && !event.shiftKey) { event.preventDefault(); event.currentTarget.form?.requestSubmit(); } }} />
            <button className="scp-career-chat-send" type="submit" disabled={loading || !draft.trim()} aria-label="Send message">
              {loading ? <LoaderCircle size={17} className="scp-career-chat-spin" /> : <Send size={16} />}<span>{loading ? 'Sending' : 'Send'}</span>
            </button>
          </form>
          <p className="scp-career-chat-footnote">Replies can use your saved progress while you are signed in.</p>
        </section>
      )}
      <button className="scp-career-chat-launcher" type="button" aria-label={open ? 'Minimize Career Helper' : 'Open Career Helper'} aria-expanded={open} onClick={() => setOpen((value) => !value)}>
        <Bot size={25} />
        <span className="scp-career-chat-launcher-dot" aria-hidden="true" />
      </button>
    </div>
  );
}
