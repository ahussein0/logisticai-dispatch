export default function PackageList({ packages, drivers }) {
  const driverMap = Object.fromEntries(drivers.map(d => [d.id, d]));
  const grouped = {};

  drivers.forEach(d => { grouped[d.id] = { driver: d, pkgs: [] }; });
  packages.forEach(p => {
    if (grouped[p.driverId]) grouped[p.driverId].pkgs.push(p);
    else if (p.driverId) grouped[p.driverId] = { driver: { id: p.driverId, name: p.driverId, status: 'on-time' }, pkgs: [p] };
  });

  const statusDotClass = (status) => {
    if (status === 'delayed') return 'driver-dot driver-dot--delayed';
    if (status === 'off-route') return 'driver-dot driver-dot--off-route';
    return 'driver-dot driver-dot--on-time';
  };

  return (
    <div className="package-list">
      <h2>Fleet Packages</h2>
      {Object.values(grouped).map(({ driver, pkgs }) => (
        <div key={driver.id} className="driver-group">
          <div className="driver-header">
            <span className={statusDotClass(driver.status)} />
            <span>{driver.name}</span>
            <span style={{ color: 'var(--text-muted)', fontWeight: 400, fontSize: 10 }}>({driver.id})</span>
          </div>
          {pkgs.length === 0 && <div style={{ color: 'var(--text-muted)', fontSize: 11, paddingLeft: 16 }}>No packages</div>}
          {pkgs.map(pkg => (
            <div key={pkg.id} className="pkg-item">
              <div className="pkg-row1">
                <span className="pkg-id">{pkg.id}</span>
                <span className={`pkg-status-badge pkg-status-badge--${pkg.status}`}>{pkg.status.replace('_', ' ')}</span>
              </div>
              <div className="pkg-recipient">{pkg.recipient}</div>
              <div className="pkg-address">{pkg.address}</div>
              <div className="pkg-eta">Due: {pkg.scheduledDelivery}</div>
            </div>
          ))}
        </div>
      ))}
    </div>
  );
}
