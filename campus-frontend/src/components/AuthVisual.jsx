import { useState } from "react";
import { Icon } from "./ui";

const LIVE_CARDS = [
  { id: "c1", slot: "card-a", title: "AI Innovation Summit", meta: "Auditorium · 10:00 AM", tag: "Confirmed" },
  { id: "c2", slot: "card-b", title: "Department Sync", meta: "Room A303 · 02:00 PM", tag: "Meeting" },
  { id: "c3", slot: "card-c", title: "Robotics Workshop", meta: "Lab AB03 · 11:15 AM", tag: "Venue Ready" },
];

export default function AuthVisual() {
  const [tilt, setTilt] = useState({ x: 0, y: 0 });

  const handleMove = (e) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const nx = (e.clientX - rect.left) / rect.width - 0.5;
    const ny = (e.clientY - rect.top) / rect.height - 0.5;
    setTilt({ x: Number((-ny * 7).toFixed(2)), y: Number((nx * 9).toFixed(2)) });
  };

  const resetTilt = () => setTilt({ x: 0, y: 0 });

  return (
    <div
      className="auth-stage"
      aria-hidden="true"
      onMouseMove={handleMove}
      onMouseLeave={resetTilt}
    >
      {/* Ambient studio lighting & perspective floor grid */}
      <div className="stage-glow stage-glow-top" />
      <div className="stage-glow stage-glow-bottom" />
      <div className="stage-floor-grid" />

      {/* Cinematic camera container with gentle continuous drift + subtle pointer parallax */}
      <div
        className="stage-camera"
        style={{
          "--cam-rx": `${tilt.x}deg`,
          "--cam-ry": `${tilt.y}deg`,
        }}
      >
        <div className="stage-camera-drift">
          {/* Animated golden light trails connecting 3D elements */}
          <svg className="stage-trails" viewBox="0 0 560 420" fill="none">
            <defs>
              <linearGradient id="goldTrail" x1="0%" y1="0%" x2="100%" y2="0%">
                <stop offset="0%" stopColor="#DE9E48" stopOpacity="0" />
                <stop offset="45%" stopColor="#F5DBA8" stopOpacity="0.95" />
                <stop offset="100%" stopColor="#C18A55" stopOpacity="0" />
              </linearGradient>
            </defs>
            <path
              className="trail-base"
              d="M92 296 C 155 245, 200 220, 280 205 C 365 190, 415 150, 468 116"
            />
            <path
              className="trail-flow trail-flow-1"
              d="M92 296 C 155 245, 200 220, 280 205 C 365 190, 415 150, 468 116"
              stroke="url(#goldTrail)"
            />
            <path
              className="trail-base"
              d="M110 112 C 180 140, 218 188, 280 205 C 350 224, 410 278, 456 306"
            />
            <path
              className="trail-flow trail-flow-2"
              d="M110 112 C 180 140, 218 188, 280 205 C 350 224, 410 278, 456 306"
              stroke="url(#goldTrail)"
            />
          </svg>

          {/* Concentric rotating bronze & champagne-gold 3D gyroscopic rings */}
          <div className="gyro-ring gyro-ring-outer" />
          <div className="gyro-ring gyro-ring-mid" />
          <div className="gyro-ring gyro-ring-inner" />

          {/* Orbiting feature symbol nodes at different speeds */}
          <div className="orbit-track orbit-track-1">
            <div className="orbit-node">
              <Icon name="calendar" size={16} />
            </div>
          </div>
          <div className="orbit-track orbit-track-2">
            <div className="orbit-node">
              <Icon name="users" size={16} />
            </div>
          </div>
          <div className="orbit-track orbit-track-3">
            <div className="orbit-node">
              <Icon name="building" size={15} />
            </div>
          </div>

          {/* 3D Venue Buildings with glowing golden ripple beacons */}
          <div className="venue-cluster venue-left">
            <div className="venue-beacon">
              <span className="beacon-core" />
              <span className="beacon-ripple" />
              <span className="beacon-ripple delay" />
            </div>
            <div className="iso-building tall">
              <span className="iso-face iso-top" />
              <span className="iso-face iso-front" />
              <span className="iso-face iso-side" />
            </div>
            <span className="venue-chip">AB03</span>
          </div>

          <div className="venue-cluster venue-right">
            <div className="venue-beacon">
              <span className="beacon-core" />
              <span className="beacon-ripple" />
              <span className="beacon-ripple delay" />
            </div>
            <div className="iso-building wide">
              <span className="iso-face iso-top" />
              <span className="iso-face iso-front" />
              <span className="iso-face iso-side" />
            </div>
            <span className="venue-chip">Auditorium</span>
          </div>

          {/* Central 3D Translucent Glass Calendar & Event Planner */}
          <div className="glass-planner">
            <div className="planner-sheen" />
            <div className="planner-back-plate" />
            <div className="planner-body">
              <div className="planner-top">
                <div className="planner-dots">
                  <i />
                  <i />
                  <i />
                </div>
                <span>CampusSync · 2026</span>
                <span className="planner-live-pill">LIVE</span>
              </div>

              <div className="planner-week">
                <span>M</span>
                <span>T</span>
                <span>W</span>
                <span className="active">T</span>
                <span>F</span>
                <span>S</span>
              </div>

              <div className="planner-center-row">
                {/* Flipping 3D Calendar Date Cube/Pages */}
                <div className="cal-flip-deck">
                  <div className="cal-flip-base">
                    <small>DEC</small>
                    <strong>16</strong>
                  </div>
                  <div className="cal-flip-leaf cal-leaf-1">
                    <small>DEC</small>
                    <strong>17</strong>
                  </div>
                  <div className="cal-flip-leaf cal-leaf-2">
                    <small>DEC</small>
                    <strong>18</strong>
                  </div>
                </div>

                {/* Live Schedule Bars */}
                <div className="planner-bars">
                  <div className="p-bar gold">
                    <i />
                    <span>Seminar Hall · 09:30</span>
                  </div>
                  <div className="p-bar bronze">
                    <i />
                    <span>Faculty Sync · 11:15</span>
                  </div>
                  <div className="p-bar cream">
                    <i />
                    <span>Room A303 · 02:30</span>
                  </div>
                </div>
              </div>
            </div>
          </div>

          {/* Smoothly appearing & disappearing floating glass event cards */}
          {LIVE_CARDS.map((c) => (
            <div key={c.id} className={`float-event-card ${c.slot}`}>
              <span className="fec-dot" />
              <div className="fec-copy">
                <strong>{c.title}</strong>
                <small>{c.meta}</small>
              </div>
              <span className="fec-tag">{c.tag}</span>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
