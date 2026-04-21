export default function AIFeed({ items }) {
  return (
    <div className="ai-feed">
      <h2>AI Activity Feed</h2>
      {items.length === 0 && (
        <div className="feed-empty">Listening for fleet events...</div>
      )}
      {items.map((item, i) => (
        <div key={i} className={`feed-item feed-item--${item.type}`}>
          <div className="feed-time">{item.timestamp}</div>
          <div className="feed-msg">{item.message}</div>
        </div>
      ))}
    </div>
  );
}
