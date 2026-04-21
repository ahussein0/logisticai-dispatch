import express from 'express';
import { createServer } from 'http';
import { Server } from 'socket.io';
import { fileURLToPath } from 'url';
import { dirname, join } from 'path';
import rateLimit from 'express-rate-limit';
import OpenAI from 'openai';

const __dirname = dirname(fileURLToPath(import.meta.url));

const app = express();
const httpServer = createServer(app);
const io = new Server(httpServer, {
  cors: { origin: '*' }
});

app.use(express.json());

// Serve built frontend in production
const distPath = join(__dirname, '../client/dist');
app.use(express.static(distPath));

// --- In-memory fleet state ---

const SAN_FRANCISCO_CENTER = [37.7749, -122.4194];

function randomOffset(base, range) {
  return base + (Math.random() - 0.5) * range;
}

function generateRoute(startLat, startLng, numWaypoints = 8) {
  const waypoints = [];
  let lat = startLat;
  let lng = startLng;
  for (let i = 0; i < numWaypoints; i++) {
    lat += (Math.random() - 0.5) * 0.015;
    lng += (Math.random() - 0.5) * 0.015;
    waypoints.push([parseFloat(lat.toFixed(5)), parseFloat(lng.toFixed(5))]);
  }
  return waypoints;
}

const DRIVER_NAMES = ['Marcus T.', 'Lena R.', 'Jorge P.', 'Aisha M.', 'Chen W.', 'Fatima B.'];
const RECIPIENT_NAMES = [
  'Acme Warehouse', 'Bay Coffee Co.', 'Sunset Deli', 'Harbor Books',
  'Tech Solutions Inc.', 'Green Grocer', 'City Medical', 'Sunrise Bakery',
  'Pacific Insurance', 'Metro Supply', 'Golden Gate Foods', 'Union Square Gifts',
  'Marina Market', 'Chinatown Imports', 'SoMa Startup Hub', 'Castro Hardware',
  'Mission Arts Studio', 'Richmond Pharmacy', 'Haight Street Records', 'Noe Valley Boutique'
];
const ADDRESSES = [
  '400 Market St', '222 Columbus Ave', '1 Ferry Building', '100 Van Ness Ave',
  '500 Howard St', '1600 Mission St', '2100 Bryant St', '3500 16th St',
  '750 Valencia St', '200 Larkin St', '900 Bush St', '600 Geary St',
  '1800 Fillmore St', '450 Divisadero St', '2500 Sunset Blvd', '300 Capp St',
  '800 Irving St', '1200 Geneva Ave', '400 Cortland Ave', '150 Portola Dr'
];

function generateInitialFleet() {
  const drivers = [];
  const packages = [];
  let pkgIdx = 0;

  DRIVER_NAMES.forEach((name, i) => {
    const id = `D-0${i + 1}`;
    const lat = randomOffset(SAN_FRANCISCO_CENTER[0], 0.06);
    const lng = randomOffset(SAN_FRANCISCO_CENTER[1], 0.06);
    const statuses = ['on-time', 'on-time', 'on-time', 'delayed', 'on-time', 'off-route'];
    const status = statuses[i];
    const routeWaypoints = generateRoute(lat, lng);
    const pkgCount = i < 2 ? 4 : i < 4 ? 3 : 2;
    const pkgIds = [];

    for (let j = 0; j < pkgCount; j++) {
      const pkgId = `PKG-${1000 + pkgIdx}`;
      pkgIds.push(pkgId);
      const pkgStatuses = ['in_transit', 'in_transit', 'picked_up', 'delayed', 'in_transit',
        'in_transit', 'in_transit', 'delivered', 'in_transit', 'in_transit',
        'in_transit', 'in_transit', 'picked_up', 'in_transit', 'delayed',
        'in_transit', 'in_transit', 'in_transit', 'in_transit', 'delivered'];
      const hour = 10 + Math.floor(Math.random() * 8);
      const minute = Math.floor(Math.random() / 15) * 15;
      const period = hour < 12 ? 'AM' : 'PM';
      const displayHour = hour > 12 ? hour - 12 : hour;
      const timeStr = `${displayHour}:${String(minute).padStart(2, '0')} ${period}`;

      packages.push({
        id: pkgId,
        driverId: id,
        status: pkgStatuses[pkgIdx % pkgStatuses.length],
        scheduledDelivery: timeStr,
        estimatedDelivery: timeStr,
        recipient: RECIPIENT_NAMES[pkgIdx % RECIPIENT_NAMES.length],
        address: ADDRESSES[pkgIdx % ADDRESSES.length]
      });
      pkgIdx++;
    }

    drivers.push({
      id,
      name,
      lat: parseFloat(lat.toFixed(5)),
      lng: parseFloat(lng.toFixed(5)),
      status,
      packageIds: pkgIds,
      routeWaypoints,
      currentWaypointIndex: 0,
      etaMinutes: 5 + Math.floor(Math.random() * 45)
    });
  });

  return { drivers, packages };
}

let { drivers, packages } = generateInitialFleet();

const aiFeedHistory = [];

function getFleetSnapshot() {
  const delayed = drivers.filter(d => d.status === 'delayed').length;
  const offRoute = drivers.filter(d => d.status === 'off-route').length;
  const onTimeCount = drivers.length - delayed - offRoute;
  const onTimeRate = Math.round((onTimeCount / drivers.length) * 100);

  return {
    timestamp: new Date().toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit', hour12: true }),
    onTimeRate,
    delayedCount: delayed + offRoute,
    drivers: drivers.map(d => ({
      id: d.id,
      name: d.name,
      status: d.status,
      etaMinutes: d.etaMinutes,
      packageCount: d.packageIds.length
    })),
    packages: packages.map(p => ({
      id: p.id,
      driverId: p.driverId,
      status: p.status,
      scheduledDelivery: p.scheduledDelivery,
      estimatedDelivery: p.estimatedDelivery,
      recipient: p.recipient
    }))
  };
}

// --- GPS simulation ---
setInterval(() => {
  drivers.forEach(driver => {
    const waypoints = driver.routeWaypoints;
    const nextIdx = (driver.currentWaypointIndex + 1) % waypoints.length;
    const target = waypoints[nextIdx];

    // Move toward next waypoint incrementally
    const step = 0.3;
    driver.lat += (target[0] - driver.lat) * step;
    driver.lng += (target[1] - driver.lng) * step;
    driver.lat = parseFloat(driver.lat.toFixed(5));
    driver.lng = parseFloat(driver.lng.toFixed(5));

    const dist = Math.hypot(target[0] - driver.lat, target[1] - driver.lng);
    if (dist < 0.001) {
      driver.currentWaypointIndex = nextIdx;
    }

    // Occasionally shift status
    if (Math.random() < 0.003) {
      const prevStatus = driver.status;
      const roll = Math.random();
      if (roll < 0.6) driver.status = 'on-time';
      else if (roll < 0.85) driver.status = 'delayed';
      else driver.status = 'off-route';

      if (prevStatus !== driver.status && (prevStatus === 'on-time' || driver.status === 'off-route')) {
        const msg = driver.status === 'off-route'
          ? `${driver.name} has deviated from the planned route. Rerouting may be needed.`
          : driver.status === 'delayed'
          ? `${driver.name} is now running behind schedule.`
          : `${driver.name} is back on schedule.`;

        const feedItem = {
          timestamp: new Date().toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit', hour12: true }),
          type: 'event',
          message: msg
        };
        aiFeedHistory.unshift(feedItem);
        if (aiFeedHistory.length > 50) aiFeedHistory.pop();
        io.emit('ai:feed', feedItem);
      }
    }

    // Adjust ETA slightly
    driver.etaMinutes = Math.max(1, driver.etaMinutes + (Math.random() < 0.5 ? -1 : 1));

    io.emit('driver:position', {
      driverId: driver.id,
      lat: driver.lat,
      lng: driver.lng,
      status: driver.status
    });
  });
}, 2000);

// Package status transitions
setInterval(() => {
  packages.forEach(pkg => {
    if (pkg.status === 'delivered') return;
    if (Math.random() < 0.02) {
      const transitions = {
        pending: 'picked_up',
        picked_up: 'in_transit',
        in_transit: Math.random() < 0.8 ? 'delivered' : 'delayed',
        delayed: 'in_transit'
      };
      const prev = pkg.status;
      const next = transitions[pkg.status];
      if (next) {
        pkg.status = next;
        io.emit('package:status', {
          packageId: pkg.id,
          status: pkg.status,
          message: `${pkg.id} status updated: ${prev} → ${next}`
        });

        if (next === 'delivered') {
          const feedItem = {
            timestamp: new Date().toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit', hour12: true }),
            type: 'ai',
            message: `Package ${pkg.id} delivered to ${pkg.recipient} at ${pkg.address}. On-time delivery confirmed.`
          };
          aiFeedHistory.unshift(feedItem);
          if (aiFeedHistory.length > 50) aiFeedHistory.pop();
          io.emit('ai:feed', feedItem);
        }
      }
    }
  });
}, 5000);

// Fleet stats broadcast
setInterval(() => {
  const delayed = drivers.filter(d => d.status === 'delayed').length;
  const offRoute = drivers.filter(d => d.status === 'off-route').length;
  const onTimeCount = drivers.length - delayed - offRoute;
  const onTimeRate = Math.round((onTimeCount / drivers.length) * 100);
  const inTransitPkgs = packages.filter(p => p.status === 'in_transit' || p.status === 'picked_up').length;

  io.emit('fleet:stats', {
    onTimeRate,
    activeDrivers: drivers.length,
    inTransit: inTransitPkgs,
    delayed: delayed + offRoute
  });
}, 5000);

// --- API Routes ---

const queryLimiter = rateLimit({
  windowMs: 60 * 1000,
  max: 10,
  message: { error: 'Rate limit exceeded. Try again in a minute.' }
});

const openai = process.env.OPENAI_API_KEY
  ? new OpenAI({ apiKey: process.env.OPENAI_API_KEY })
  : null;

app.post('/api/query', queryLimiter, async (req, res) => {
  const { query } = req.body;
  if (!query || typeof query !== 'string' || query.trim().length === 0) {
    return res.status(400).json({ error: 'Query is required.' });
  }

  const snapshot = getFleetSnapshot();
  const systemPrompt = `You are an AI assistant for a logistics dispatch dashboard.
You have real-time access to the fleet state. Answer the dispatcher's question concisely and specifically.
Focus on actionable insights. Current fleet snapshot:
${JSON.stringify(snapshot, null, 2)}`;

  if (!openai) {
    // Demo mode: return a canned response based on query keywords
    const q = query.toLowerCase();
    let answer;
    if (q.includes('risk') || q.includes('missing') || q.includes('afternoon')) {
      const delayed = drivers.filter(d => d.status === 'delayed' || d.status === 'off-route');
      answer = delayed.length > 0
        ? `${delayed.map(d => d.name).join(' and ')} ${delayed.length === 1 ? 'is' : 'are'} at risk. ${delayed[0].name} has ${delayed[0].etaMinutes} min ETA with delayed status — afternoon windows are tight. Recommend immediate dispatch call.`
        : 'All drivers are currently on-time. No immediate risk to afternoon windows.';
    } else if (q.includes('delay') || q.includes('causing')) {
      const delayed = drivers.filter(d => d.status === 'delayed' || d.status === 'off-route');
      answer = delayed.length > 0
        ? `Primary delay source: ${delayed[0].name} in the SoMa district with ${delayed[0].packageIds.length} packages. Suggest redistributing 1-2 packages to nearest on-time driver. Current on-time rate: ${snapshot.onTimeRate}%.`
        : `No significant delays. On-time rate is ${snapshot.onTimeRate}%. Fleet is operating within normal parameters.`;
    } else if (q.includes('on-time rate') || q.includes('schedule')) {
      const onTime = drivers.filter(d => d.status === 'on-time').length;
      answer = `If delayed drivers recover, projected on-time rate: ${Math.min(100, snapshot.onTimeRate + Math.round((drivers.length - onTime) / drivers.length * 15))}%. Currently ${onTime}/${drivers.length} drivers on schedule with ${snapshot.onTimeRate}% fleet-wide on-time rate.`;
    } else {
      answer = `Fleet status: ${snapshot.onTimeRate}% on-time rate. ${snapshot.delayedCount} driver(s) delayed. ${packages.filter(p => p.status === 'delivered').length} packages delivered out of ${packages.length} total. All routes active.`;
    }
    return res.json({ answer });
  }

  try {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 10000);

    const completion = await openai.chat.completions.create({
      model: 'gpt-4o',
      messages: [
        { role: 'system', content: systemPrompt },
        { role: 'user', content: query }
      ],
      max_tokens: 300
    }, { signal: controller.signal });

    clearTimeout(timeout);
    const answer = completion.choices[0].message.content;
    res.json({ answer });
  } catch (err) {
    if (err.name === 'AbortError') {
      return res.status(408).json({ error: 'AI unavailable — try again' });
    }
    console.error('OpenAI error:', err.message);
    res.status(500).json({ error: 'AI unavailable — try again' });
  }
});

app.get('/healthz', (req, res) => res.json({ status: 'ok' }));

app.get('/api/fleet', (req, res) => res.json(getFleetSnapshot()));

app.get('/api/feed', (req, res) => res.json(aiFeedHistory));

// SPA fallback
app.get('*', (req, res) => {
  const index = join(distPath, 'index.html');
  res.sendFile(index, err => {
    if (err) res.status(200).send('<html><body>Dev server: open the Vite dev server on port 5173</body></html>');
  });
});

// --- Socket.io ---
io.on('connection', socket => {
  socket.emit('fleet:snapshot', getFleetSnapshot());
  socket.emit('feed:history', aiFeedHistory.slice(0, 20));
});

const PORT = process.env.PORT || 3000;
httpServer.listen(PORT, () => {
  console.log(`LogisticAI server running on http://localhost:${PORT}`);
  if (!process.env.OPENAI_API_KEY) {
    console.log('  OPENAI_API_KEY not set — running in demo mode');
  }
});
