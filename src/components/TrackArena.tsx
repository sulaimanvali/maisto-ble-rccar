import { useEffect, useRef, useState } from 'react';
import { RotateCcw, Flag } from 'lucide-react';
import { computeEffectiveControls } from '../lib/bleProtocol';
import type {
  ArenaTelemetry,
  CalibrationSettings,
  ControlState,
  TrackCourse,
} from '../types/rc';

interface TrackArenaProps {
  controlRef: React.RefObject<ControlState>;
  calibration: CalibrationSettings;
  course: TrackCourse;
  onChangeCourse: (course: TrackCourse) => void;
  isBleConnected: boolean;
  activeStuntName: string | null;
}

interface Cone {
  x: number;
  y: number;
  vx: number;
  vy: number;
  knocked: boolean;
}

interface SkidMark {
  x1: number;
  y1: number;
  x2: number;
  y2: number;
  alpha: number;
}

function buildCourseCones(course: TrackCourse, w: number, h: number): Cone[] {
  const cx = w / 2;
  const cy = h / 2;
  if (course === 'slalom') {
    const xs = [-260, -160, -60, 40, 140, 240];
    return xs.map((dx, i) => ({
      x: cx + dx,
      y: cy + (i % 2 === 0 ? -42 : 42),
      vx: 0,
      vy: 0,
      knocked: false,
    }));
  }
  if (course === 'gymkhana') {
    return [
      { x: cx - 190, y: cy - 65, vx: 0, vy: 0, knocked: false },
      { x: cx - 190, y: cy + 65, vx: 0, vy: 0, knocked: false },
      { x: cx, y: cy, vx: 0, vy: 0, knocked: false },
      { x: cx + 190, y: cy - 65, vx: 0, vy: 0, knocked: false },
      { x: cx + 190, y: cy + 65, vx: 0, vy: 0, knocked: false },
    ];
  }
  // oval pit inner apex cones
  return [
    { x: cx - 175, y: cy - 58, vx: 0, vy: 0, knocked: false },
    { x: cx + 175, y: cy - 58, vx: 0, vy: 0, knocked: false },
    { x: cx - 175, y: cy + 58, vx: 0, vy: 0, knocked: false },
    { x: cx + 175, y: cy + 58, vx: 0, vy: 0, knocked: false },
  ];
}

function formatLapMs(ms: number): string {
  const totalSec = ms / 1000;
  const mins = Math.floor(totalSec / 60);
  const secs = (totalSec % 60).toFixed(1).padStart(4, '0');
  return mins > 0 ? `${mins}:${secs}` : `${secs}s`;
}

export function TrackArena({
  controlRef,
  calibration,
  course,
  onChangeCourse,
  isBleConnected,
  activeStuntName,
}: TrackArenaProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const calibrationRef = useRef(calibration);
  calibrationRef.current = calibration;

  const courseRef = useRef(course);
  courseRef.current = course;

  const [telemetry, setTelemetry] = useState<ArenaTelemetry>({
    speedKmh: 0,
    steeringDeg: 0,
    motorLoadPct: 0,
    lapTimeMs: 0,
    bestLapMs: null,
    conesHit: 0,
    totalCones: 6,
    lapsCompleted: 0,
  });

  const simRef = useRef({
    x: 450,
    y: 230,
    vx: 0,
    vy: 0,
    angle: 0,
    speed: 0,
    cones: buildCourseCones(course, 900, 380),
    skids: [] as SkidMark[],
    lapStartMs: performance.now(),
    bestLapMs: null as number | null,
    lapsCompleted: 0,
    passedMidpoint: false,
    resetRequested: false,
  });

  useEffect(() => {
    simRef.current.cones = buildCourseCones(course, 900, 380);
    simRef.current.x = course === 'slalom' ? 120 : 450;
    simRef.current.y = course === 'oval' ? 285 : 190;
    simRef.current.vx = 0;
    simRef.current.vy = 0;
    simRef.current.speed = 0;
    simRef.current.angle = 0;
    simRef.current.skids = [];
    simRef.current.lapStartMs = performance.now();
    simRef.current.passedMidpoint = false;
  }, [course]);

  const handleResetCar = () => {
    const s = simRef.current;
    s.x = courseRef.current === 'slalom' ? 120 : 450;
    s.y = courseRef.current === 'oval' ? 285 : 190;
    s.vx = 0;
    s.vy = 0;
    s.speed = 0;
    s.angle = 0;
    s.cones = buildCourseCones(courseRef.current, 900, 380);
    s.skids = [];
    s.lapStartMs = performance.now();
    s.passedMidpoint = false;
  };

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    let rafId = 0;
    let lastTime = performance.now();
    let lastUiSync = 0;

    const W = 900;
    const H = 380;

    const step = (now: number) => {
      const dt = Math.min(0.05, (now - lastTime) / 1000);
      lastTime = now;

      const ctrl = controlRef.current;
      const cal = calibrationRef.current;
      const eff = computeEffectiveControls(ctrl, cal);
      const s = simRef.current;

      const maxSpeed = ctrl.boost ? 370 : 285;
      const targetAccel = eff.throttle * 430;

      // Apply forward/reverse thrust along heading
      if (ctrl.brakeActive) {
        s.vx *= Math.pow(0.08, dt);
        s.vy *= Math.pow(0.08, dt);
      } else {
        s.vx += Math.cos(s.angle) * targetAccel * dt;
        s.vy += Math.sin(s.angle) * targetAccel * dt;
      }

      // Separate forward and lateral velocity for crisp 1:41 tire grip + slight drift on boost/hard turn
      const forwardX = Math.cos(s.angle);
      const forwardY = Math.sin(s.angle);
      const rightX = -forwardY;
      const rightY = forwardX;

      const forwardVel = s.vx * forwardX + s.vy * forwardY;
      const lateralVel = s.vx * rightX + s.vy * rightY;

      const grip = ctrl.boost || Math.abs(eff.steering) > 0.85 ? 5.2 : 9.5;
      const dampedLateral = lateralVel * Math.exp(-grip * dt);
      const drag = Math.abs(eff.throttle) < 0.04 ? 2.4 : 1.15;
      const dampedForward = Math.max(
        -maxSpeed * 0.55,
        Math.min(maxSpeed, forwardVel * Math.exp(-drag * dt))
      );

      s.vx = forwardX * dampedForward + rightX * dampedLateral;
      s.vy = forwardY * dampedForward + rightY * dampedLateral;
      s.speed = Math.hypot(s.vx, s.vy);

      // Steering proportional to forward/reverse speed
      const turnDir = dampedForward >= -5 ? 1 : -1;
      const speedFactor = Math.min(1, s.speed / 75);
      const turnRate = 3.15 * eff.steering * speedFactor * turnDir;
      s.angle += turnRate * dt;

      const prevX = s.x;
      const prevY = s.y;
      s.x += s.vx * dt;
      s.y += s.vy * dt;

      // Arena perimeter bounce with cushion
      const margin = 32;
      if (s.x < margin) {
        s.x = margin;
        s.vx = Math.abs(s.vx) * 0.45;
      } else if (s.x > W - margin) {
        s.x = W - margin;
        s.vx = -Math.abs(s.vx) * 0.45;
      }
      if (s.y < margin) {
        s.y = margin;
        s.vy = Math.abs(s.vy) * 0.45;
      } else if (s.y > H - margin) {
        s.y = H - margin;
        s.vy = -Math.abs(s.vy) * 0.45;
      }

      // Skid marks when drifting or hard braking at speed
      if ((Math.abs(lateralVel) > 48 || (ctrl.brakeActive && s.speed > 95)) && s.speed > 40) {
        const rearOffset = -18;
        const trackHalf = 10;
        const rx1 = prevX + Math.cos(s.angle) * rearOffset - Math.sin(s.angle) * trackHalf;
        const ry1 = prevY + Math.sin(s.angle) * rearOffset + Math.cos(s.angle) * trackHalf;
        const rx2 = s.x + Math.cos(s.angle) * rearOffset - Math.sin(s.angle) * trackHalf;
        const ry2 = s.y + Math.sin(s.angle) * rearOffset + Math.cos(s.angle) * trackHalf;
        s.skids.push({ x1: rx1, y1: ry1, x2: rx2, y2: ry2, alpha: 0.42 });

        const lx1 = prevX + Math.cos(s.angle) * rearOffset + Math.sin(s.angle) * trackHalf;
        const ly1 = prevY + Math.sin(s.angle) * rearOffset - Math.cos(s.angle) * trackHalf;
        const lx2 = s.x + Math.cos(s.angle) * rearOffset + Math.sin(s.angle) * trackHalf;
        const ly2 = s.y + Math.sin(s.angle) * rearOffset - Math.cos(s.angle) * trackHalf;
        s.skids.push({ x1: lx1, y1: ly1, x2: lx2, y2: ly2, alpha: 0.42 });

        if (s.skids.length > 260) {
          s.skids.splice(0, s.skids.length - 260);
        }
      }

      // Fade skid marks gently
      for (let i = s.skids.length - 1; i >= 0; i--) {
        s.skids[i].alpha -= dt * 0.045;
        if (s.skids[i].alpha <= 0.01) {
          s.skids.splice(i, 1);
        }
      }

      // Cone collisions
      for (const cone of s.cones) {
        const dx = cone.x - s.x;
        const dy = cone.y - s.y;
        const dist = Math.hypot(dx, dy);
        if (dist < 24 && dist > 0.1) {
          const nx = dx / dist;
          const ny = dy / dist;
          cone.vx = nx * Math.max(90, s.speed * 0.9);
          cone.vy = ny * Math.max(90, s.speed * 0.9);
          cone.knocked = true;
        }
        cone.x += cone.vx * dt;
        cone.y += cone.vy * dt;
        cone.vx *= Math.exp(-4.5 * dt);
        cone.vy *= Math.exp(-4.5 * dt);
        cone.x = Math.max(20, Math.min(W - 20, cone.x));
        cone.y = Math.max(20, Math.min(H - 20, cone.y));
      }

      // Lap timing gate (center-bottom start/finish line)
      if (s.y < H * 0.42) {
        s.passedMidpoint = true;
      }
      if (
        s.passedMidpoint &&
        Math.abs(s.x - W / 2) < 28 &&
        s.y > H * 0.62 &&
        now - s.lapStartMs > 2200
      ) {
        const lapDuration = now - s.lapStartMs;
        s.lapStartMs = now;
        s.passedMidpoint = false;
        s.lapsCompleted += 1;
        if (s.bestLapMs === null || lapDuration < s.bestLapMs) {
          s.bestLapMs = lapDuration;
        }
      }

      // --- RENDER ARENA ---
      ctx.clearRect(0, 0, W, H);

      // Asphalt base gradient
      const bgGrad = ctx.createRadialGradient(W / 2, H / 2, 40, W / 2, H / 2, 540);
      bgGrad.addColorStop(0, '#141D2E');
      bgGrad.addColorStop(1, '#0B111D');
      ctx.fillStyle = bgGrad;
      ctx.fillRect(0, 0, W, H);

      // Subtle track grid lines
      ctx.strokeStyle = 'rgba(148, 163, 184, 0.06)';
      ctx.lineWidth = 1;
      for (let gx = 45; gx < W; gx += 45) {
        ctx.beginPath();
        ctx.moveTo(gx, 0);
        ctx.lineTo(gx, H);
        ctx.stroke();
      }
      for (let gy = 45; gy < H; gy += 45) {
        ctx.beginPath();
        ctx.moveTo(0, gy);
        ctx.lineTo(W, gy);
        ctx.stroke();
      }

      // Course markings
      ctx.save();
      if (courseRef.current === 'oval') {
        ctx.strokeStyle = 'rgba(0, 119, 255, 0.25)';
        ctx.lineWidth = 3;
        ctx.setLineDash([14, 10]);
        ctx.beginPath();
        ctx.roundRect(125, 70, W - 250, H - 140, 115);
        ctx.stroke();
      } else if (courseRef.current === 'gymkhana') {
        ctx.strokeStyle = 'rgba(0, 119, 255, 0.22)';
        ctx.lineWidth = 2;
        ctx.setLineDash([10, 10]);
        ctx.beginPath();
        ctx.arc(W / 2 - 190, H / 2, 92, 0, Math.PI * 2);
        ctx.stroke();
        ctx.beginPath();
        ctx.arc(W / 2 + 190, H / 2, 92, 0, Math.PI * 2);
        ctx.stroke();
      } else {
        // Slalom guide arc
        ctx.strokeStyle = 'rgba(0, 119, 255, 0.2)';
        ctx.lineWidth = 2;
        ctx.setLineDash([8, 10]);
        ctx.beginPath();
        ctx.moveTo(90, H / 2);
        ctx.bezierCurveTo(260, H / 2 - 120, 640, H / 2 + 120, W - 90, H / 2);
        ctx.stroke();
      }
      ctx.restore();

      // Checkered Start/Finish Gate at bottom center
      const gateX = W / 2 - 6;
      const gateY = H - 115;
      for (let r = 0; r < 8; r++) {
        for (let c = 0; c < 2; c++) {
          ctx.fillStyle = (r + c) % 2 === 0 ? 'rgba(241,245,249,0.55)' : 'rgba(15,23,42,0.7)';
          ctx.fillRect(gateX + c * 6, gateY + r * 9, 6, 9);
        }
      }

      // Perimeter curb stripes
      ctx.strokeStyle = 'rgba(0, 119, 255, 0.35)';
      ctx.lineWidth = 2;
      ctx.strokeRect(16, 16, W - 32, H - 32);

      // Skid marks
      for (const skid of s.skids) {
        ctx.strokeStyle = `rgba(2, 6, 15, ${skid.alpha})`;
        ctx.lineWidth = 3.2;
        ctx.beginPath();
        ctx.moveTo(skid.x1, skid.y1);
        ctx.lineTo(skid.x2, skid.y2);
        ctx.stroke();
      }

      // Draw Cones
      for (const cone of s.cones) {
        ctx.save();
        ctx.translate(cone.x, cone.y);
        ctx.fillStyle = cone.knocked ? 'rgba(249, 115, 22, 0.45)' : '#F97316';
        ctx.beginPath();
        ctx.arc(0, 0, 8, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#FFF7ED';
        ctx.beginPath();
        ctx.arc(0, 0, 3.6, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }

      // Draw Bugatti Chiron 1:41 Top-Down Die-Cast
      ctx.save();
      ctx.translate(s.x, s.y);
      ctx.rotate(s.angle);

      // Headlight beam cones
      if (ctrl.headlights) {
        const beamGrad = ctx.createLinearGradient(24, 0, 165, 0);
        beamGrad.addColorStop(0, 'rgba(219, 234, 254, 0.42)');
        beamGrad.addColorStop(1, 'rgba(147, 197, 253, 0)');
        ctx.fillStyle = beamGrad;
        ctx.beginPath();
        ctx.moveTo(24, -10);
        ctx.lineTo(165, -48);
        ctx.lineTo(165, 48);
        ctx.lineTo(24, 10);
        ctx.closePath();
        ctx.fill();
      }

      // Nitro exhaust glow
      if (ctrl.boost && Math.abs(eff.throttle) > 0.15) {
        const flameGrad = ctx.createLinearGradient(-28, 0, -52, 0);
        flameGrad.addColorStop(0, 'rgba(56, 189, 248, 0.95)');
        flameGrad.addColorStop(0.5, 'rgba(245, 158, 11, 0.85)');
        flameGrad.addColorStop(1, 'rgba(245, 158, 11, 0)');
        ctx.fillStyle = flameGrad;
        ctx.beginPath();
        ctx.moveTo(-26, -5);
        ctx.lineTo(-50 - Math.random() * 8, 0);
        ctx.lineTo(-26, 5);
        ctx.closePath();
        ctx.fill();
      }

      // Drop shadow under die-cast chassis
      ctx.fillStyle = 'rgba(0, 0, 0, 0.52)';
      ctx.beginPath();
      ctx.roundRect(-29, -15, 58, 32, 9);
      ctx.fill();

      // Steerable front wheels
      const wheelSteerAngle = eff.steering * 0.42;
      const drawWheel = (wx: number, wy: number, steer: number) => {
        ctx.save();
        ctx.translate(wx, wy);
        ctx.rotate(steer);
        ctx.fillStyle = '#0F172A';
        ctx.strokeStyle = '#475569';
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.roundRect(-5.5, -2.6, 11, 5.2, 1.5);
        ctx.fill();
        ctx.stroke();
        ctx.restore();
      };
      drawWheel(16, -13.5, wheelSteerAngle);
      drawWheel(16, 13.5, wheelSteerAngle);
      drawWheel(-16, -13.5, 0);
      drawWheel(-16, 13.5, 0);

      // Rear carbon-black half of Chiron two-tone livery
      ctx.fillStyle = '#141B29';
      ctx.beginPath();
      ctx.roundRect(-27, -13, 32, 26, [8, 2, 2, 8]);
      ctx.fill();

      // Front French Racing Blue die-cast half
      const blueGrad = ctx.createLinearGradient(-4, -13, 28, 13);
      blueGrad.addColorStop(0, '#0066FF');
      blueGrad.addColorStop(0.6, '#1485FF');
      blueGrad.addColorStop(1, '#0052CC');
      ctx.fillStyle = blueGrad;
      ctx.beginPath();
      ctx.roundRect(-4, -13, 32, 26, [2, 11, 11, 2]);
      ctx.fill();

      // Signature Bugatti C-line silver trim
      ctx.strokeStyle = '#CBD5E1';
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.moveTo(4, -12.5);
      ctx.quadraticCurveTo(-5, -8, -4, 0);
      ctx.quadraticCurveTo(-5, 8, 4, 12.5);
      ctx.stroke();

      // Sculpted windshield & roof spine
      ctx.fillStyle = '#090D16';
      ctx.beginPath();
      ctx.roundRect(-12, -8.5, 22, 17, [4, 7, 7, 4]);
      ctx.fill();

      // Center racing spine accent
      ctx.strokeStyle = 'rgba(255,255,255,0.28)';
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.moveTo(-25, 0);
      ctx.lineTo(25, 0);
      ctx.stroke();

      // Quad LED Headlight clusters
      ctx.fillStyle = ctrl.headlights ? '#F8FAFC' : '#64748B';
      ctx.fillRect(24, -10.5, 3, 4);
      ctx.fillRect(24, 6.5, 3, 4);

      // Full-width Chiron LED rear tail light bar (bright crimson when braking or reversing)
      const brakingOrReverse = ctrl.brakeActive || eff.throttle < -0.05;
      ctx.fillStyle = brakingOrReverse ? '#FF2E4C' : '#991B1B';
      ctx.fillRect(-27.2, -10, 2.5, 20);
      if (brakingOrReverse) {
        ctx.shadowColor = '#FF2E4C';
        ctx.shadowBlur = 12;
        ctx.fillRect(-27.2, -10, 2.5, 20);
        ctx.shadowBlur = 0;
      }

      ctx.restore();

      // Sync React telemetry HUD ~15Hz
      if (now - lastUiSync > 66) {
        lastUiSync = now;
        const conesHit = s.cones.filter((c) => c.knocked).length;
        const speedKmh = Math.round((s.speed / 370) * 42); // 1:41 scale speed up to ~42 km/h scale sprint
        const steeringDeg = Math.round(eff.steering * 32);
        const motorLoadPct = Math.round(
          Math.min(100, Math.abs(eff.throttle) * 100 * (ctrl.boost ? 1.15 : 1))
        );

        setTelemetry({
          speedKmh,
          steeringDeg,
          motorLoadPct,
          lapTimeMs: now - s.lapStartMs,
          bestLapMs: s.bestLapMs,
          conesHit,
          totalCones: s.cones.length,
          lapsCompleted: s.lapsCompleted,
        });
      }

      rafId = requestAnimationFrame(step);
    };

    rafId = requestAnimationFrame(step);
    return () => cancelAnimationFrame(rafId);
  }, [controlRef]);

  const courses: Array<{ id: TrackCourse; label: string }> = [
    { id: 'slalom', label: 'Slalom' },
    { id: 'gymkhana', label: 'Gymkhana' },
    { id: 'oval', label: 'Pit Oval' },
  ];

  return (
    <section className="overflow-hidden rounded-2xl border border-slate-800/90 bg-[#0D1422]">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-800/80 px-4 py-3 sm:px-5">
        <div className="flex items-center gap-3 text-xs text-slate-400">
          <span className="font-display text-sm font-semibold text-white">
            Molsheim Track Arena
          </span>
          <span aria-hidden="true">·</span>
          <span className={isBleConnected ? 'text-emerald-400 font-medium' : 'text-sky-400 font-medium'}>
            {isBleConnected ? 'Live BLE + Virtual Mirror' : 'Virtual Track Mode'}
          </span>
          {activeStuntName ? (
            <>
              <span aria-hidden="true">·</span>
              <span className="text-amber-400 font-medium">Running: {activeStuntName}</span>
            </>
          ) : null}
        </div>

        <div className="flex items-center gap-2">
          <div className="flex items-center gap-1 rounded-lg bg-slate-900/90 p-1">
            {courses.map((c) => (
              <button
                key={c.id}
                type="button"
                onClick={() => onChangeCourse(c.id)}
                className={`min-h-[32px] rounded-md px-3 py-1 text-xs font-medium transition-colors duration-150 whitespace-nowrap shrink-0 ${
                  course === c.id
                    ? 'bg-[#0066FF] text-white'
                    : 'text-slate-400 hover:text-slate-100'
                }`}
              >
                {c.label}
              </button>
            ))}
          </div>

          <button
            type="button"
            onClick={handleResetCar}
            title="Reset car & cones"
            className="inline-flex min-h-[34px] items-center gap-1.5 rounded-lg border border-slate-700/80 bg-slate-900 px-3 py-1.5 text-xs font-medium text-slate-200 transition-colors hover:border-slate-600 hover:bg-slate-800 whitespace-nowrap shrink-0"
          >
            <RotateCcw className="h-3.5 w-3.5" />
            Reset Track
          </button>
        </div>
      </div>

      <div className="relative w-full bg-[#0A0F1A]">
        <canvas
          ref={canvasRef}
          width={900}
          height={380}
          className="block h-auto w-full max-h-[380px] object-contain"
        />
      </div>

      <div className="grid grid-cols-2 divide-x divide-slate-800/80 border-t border-slate-800/80 bg-[#0A101B] sm:grid-cols-4">
        <div className="px-4 py-3">
          <div className="text-xs text-slate-400">Scale Speed</div>
          <div className="font-display mt-0.5 text-xl font-bold text-white tabular-nums">
            {telemetry.speedKmh} <span className="text-xs font-medium text-slate-400">km/h</span>
          </div>
        </div>
        <div className="px-4 py-3">
          <div className="text-xs text-slate-400">Steer Angle</div>
          <div className="font-display mt-0.5 text-xl font-bold text-sky-400 tabular-nums">
            {telemetry.steeringDeg > 0 ? `+${telemetry.steeringDeg}` : telemetry.steeringDeg}°
          </div>
        </div>
        <div className="px-4 py-3">
          <div className="text-xs text-slate-400">Motor Drive</div>
          <div className="font-display mt-0.5 text-xl font-bold text-amber-400 tabular-nums">
            {telemetry.motorLoadPct}%
          </div>
        </div>
        <div className="px-4 py-3">
          <div className="flex items-center justify-between text-xs text-slate-400">
            <span>Lap Timer</span>
            <span className="inline-flex items-center gap-1 tabular-nums">
              <Flag className="h-3 w-3 text-emerald-400" />
              {telemetry.lapsCompleted} · Cones {telemetry.conesHit}/{telemetry.totalCones}
            </span>
          </div>
          <div className="font-mono mt-0.5 text-lg font-semibold text-emerald-400 tabular-nums">
            {formatLapMs(telemetry.lapTimeMs)}
            {telemetry.bestLapMs !== null ? (
              <span className="ml-2 text-xs font-normal text-slate-400">
                Best {formatLapMs(telemetry.bestLapMs)}
              </span>
            ) : null}
          </div>
        </div>
      </div>
    </section>
  );
}
