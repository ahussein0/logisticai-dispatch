import { useState, useRef } from 'react';

const DEMO_QUERIES = [
  'Which drivers are at risk of missing their afternoon delivery windows?',
  "What's causing the most delays right now and what should I do about it?",
  "If Driver D-03 gets back on schedule, what's our on-time rate for the day?"
];

export default function CommandBar() {
  const [query, setQuery] = useState('');
  const [response, setResponse] = useState('');
  const [status, setStatus] = useState('idle'); // idle | loading | typing | error
  const inputRef = useRef(null);
  const animRef = useRef(null);

  async function submit(q) {
    const text = (q || query).trim();
    if (!text || status === 'loading' || status === 'typing') return;

    setResponse('');
    setStatus('loading');

    try {
      const res = await fetch('/api/query', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ query: text }),
        signal: AbortSignal.timeout(12000)
      });

      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        setResponse(err.error || 'AI unavailable — try again');
        setStatus('error');
        return;
      }

      const { answer } = await res.json();
      setStatus('typing');
      animateResponse(answer);
    } catch (err) {
      setResponse('AI unavailable — try again');
      setStatus('error');
    }
  }

  function animateResponse(text) {
    if (animRef.current) clearInterval(animRef.current);
    const ANIMATE_LIMIT = 500;
    const animated = text.slice(0, ANIMATE_LIMIT);
    const rest = text.slice(ANIMATE_LIMIT);
    let i = 0;
    setResponse('');

    animRef.current = setInterval(() => {
      i++;
      setResponse(animated.slice(0, i) + (i >= animated.length ? rest : ''));
      if (i >= animated.length) {
        clearInterval(animRef.current);
        setStatus('idle');
      }
    }, 20);
  }

  function handleKey(e) {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      submit();
    }
  }

  function pickDemo(q) {
    setQuery(q);
    inputRef.current?.focus();
  }

  const isLoading = status === 'loading';
  const isTyping = status === 'typing';
  const busy = isLoading || isTyping;

  return (
    <div className="command-bar">
      <div className="cmd-input-wrap">
        <div className="cmd-label">Ask about your fleet</div>
        <input
          ref={inputRef}
          className="cmd-input"
          value={query}
          onChange={e => setQuery(e.target.value)}
          onKeyDown={handleKey}
          placeholder={DEMO_QUERIES[0]}
          disabled={busy}
        />
      </div>

      {response || isLoading ? (
        <div className={`cmd-response ${isLoading ? 'cmd-response--loading' : ''} ${status === 'error' ? 'cmd-response--error' : ''}`}>
          {isLoading ? 'Analyzing fleet...' : response}
        </div>
      ) : (
        <div style={{ display: 'flex', gap: 6, flexShrink: 0 }}>
          {DEMO_QUERIES.map((q, i) => (
            <button
              key={i}
              onClick={() => pickDemo(q)}
              style={{
                background: 'var(--surface2)',
                border: '1px solid var(--border)',
                borderRadius: 6,
                color: 'var(--text-muted)',
                fontSize: 10,
                padding: '4px 8px',
                cursor: 'pointer',
                maxWidth: 120,
                overflow: 'hidden',
                textOverflow: 'ellipsis',
                whiteSpace: 'nowrap'
              }}
              title={q}
            >
              Query {i + 1}
            </button>
          ))}
        </div>
      )}

      <button className="cmd-btn" onClick={() => submit()} disabled={busy || !query.trim()}>
        {isLoading ? 'Thinking...' : isTyping ? 'Responding...' : 'Ask AI'}
      </button>
    </div>
  );
}
