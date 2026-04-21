import { useEffect, useState, useRef } from 'react';
import { io } from 'socket.io-client';
import Map from './components/Map';
import PackageList from './components/PackageList';
import CommandBar from './components/CommandBar';
import AIFeed from './components/AIFeed';

const socket = io('/', { path: '/socket.io' });

export default function App() {
  const [drivers, setDrivers] = useState([]);
  const [packages, setPackages] = useState([]);
  const [stats, setStats] = useState({ onTimeRate: 0, activeDrivers: 0, inTransit: 0, delayed: 0 });
  const [aiFeed, setAiFeed] = useState([]);
  const [connected, setConnected] = useState(false);

  useEffect(() => {
    socket.on('connect', () => setConnected(true));
    socket.on('disconnect', () => setConnected(false));

    socket.on('fleet:snapshot', (snapshot) => {
      setDrivers(snapshot.drivers || []);
      setPackages(snapshot.packages || []);
      const delayed = (snapshot.drivers || []).filter(d => d.status === 'delayed' || d.status === 'off-route').length;
      const onTime = (snapshot.drivers || []).length - delayed;
      setStats({
        onTimeRate: snapshot.onTimeRate || 0,
        activeDrivers: (snapshot.drivers || []).length,
        inTransit: (snapshot.packages || []).filter(p => p.status === 'in_transit' || p.status === 'picked_up').length,
        delayed
      });
    });

    socket.on('feed:history', (history) => {
      setAiFeed(history);
    });

    socket.on('driver:position', ({ driverId, lat, lng, status }) => {
      setDrivers(prev => prev.map(d =>
        d.id === driverId ? { ...d, lat, lng, status } : d
      ));
    });

    socket.on('package:status', ({ packageId, status }) => {
      setPackages(prev => prev.map(p =>
        p.id === packageId ? { ...p, status } : p
      ));
    });

    socket.on('fleet:stats', (newStats) => {
      setStats(newStats);
    });

    socket.on('ai:feed', (item) => {
      setAiFeed(prev => [item, ...prev].slice(0, 50));
    });

    return () => socket.removeAllListeners();
  }, []);

  return (
    <div className="app">
      <header className="header">
        <div className="header-left">
          <h1 className="logo">LogisticAI</h1>
          <span className="tagline">Dispatch Dashboard</span>
        </div>
        <div className="stats-row">
          <div className="stat">
            <span className="stat-value">{stats.onTimeRate}%</span>
            <span className="stat-label">On-Time Rate</span>
          </div>
          <div className="stat">
            <span className="stat-value">{stats.activeDrivers}</span>
            <span className="stat-label">Active Drivers</span>
          </div>
          <div className="stat">
            <span className="stat-value">{stats.inTransit}</span>
            <span className="stat-label">In Transit</span>
          </div>
          <div className={`stat ${stats.delayed > 0 ? 'stat-alert' : ''}`}>
            <span className="stat-value">{stats.delayed}</span>
            <span className="stat-label">Delayed</span>
          </div>
        </div>
        <div className={`conn-dot ${connected ? 'conn-dot--live' : ''}`} title={connected ? 'Live' : 'Connecting...'} />
      </header>

      <div className="main-grid">
        <aside className="sidebar">
          <PackageList packages={packages} drivers={drivers} />
        </aside>

        <section className="map-section">
          <Map drivers={drivers} />
        </section>

        <aside className="right-panel">
          <AIFeed items={aiFeed} />
        </aside>
      </div>

      <footer className="command-footer">
        <CommandBar />
      </footer>
    </div>
  );
}
