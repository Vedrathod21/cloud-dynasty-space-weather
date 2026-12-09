import React, { useEffect, useRef } from 'react';

interface AuroraParticleFieldProps {
  enabled: boolean;
  solarWindSpeed?: number | null;
  bzNt?: number | null;
  gLevel?: number | null;
}

interface Particle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  radius: number;
  hueColor: string;
  alpha: number;
  phase: number;
  twinkleSpeed: number;
}

const AURORA_COLORS = [
  '52, 211, 153',   // Auroral oxygen green (#34D399)
  '56, 189, 248',   // Magnetospheric cyan (#38BDF8)
  '167, 139, 250',  // Nitrogen violet (#A78BFA)
  '200, 169, 107',  // Solar gold (#C8A96B)
  '244, 114, 182',  // High-altitude magenta (#F472B6)
];

export const AuroraParticleField: React.FC<AuroraParticleFieldProps> = ({
  enabled,
  solarWindSpeed,
  bzNt,
  gLevel,
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    if (!enabled) return;
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const motionQuery =
      typeof window !== 'undefined' && typeof window.matchMedia === 'function'
        ? window.matchMedia('(prefers-reduced-motion: reduce)')
        : null;
    if (motionQuery?.matches) {
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      return;
    }

    let width = window.innerWidth;
    let height = window.innerHeight;
    let dpr = Math.min(window.devicePixelRatio || 1, 2);

    const resize = () => {
      width = window.innerWidth;
      height = window.innerHeight;
      dpr = Math.min(window.devicePixelRatio || 1, 2);
      canvas.width = Math.floor(width * dpr);
      canvas.height = Math.floor(height * dpr);
      canvas.style.width = `${width}px`;
      canvas.style.height = `${height}px`;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };
    resize();

    const speedFactor = solarWindSpeed ? Math.min(2.2, Math.max(0.75, solarWindSpeed / 450)) : 1;
    const stormBoost = typeof gLevel === 'number' ? Math.min(1.8, 1 + gLevel * 0.18) : 1;
    const southwardGlow = typeof bzNt === 'number' && bzNt < -3 ? 1.25 : 1;
    const count = Math.min(68, Math.max(28, Math.floor((width * height) / 28000)));

    const particles: Particle[] = Array.from({ length: count }, (_, idx) => {
      const hueColor = AURORA_COLORS[idx % AURORA_COLORS.length];
      return {
        x: Math.random() * width,
        y: Math.random() * height,
        vx: (0.18 + Math.random() * 0.42) * speedFactor,
        vy: (-0.12 + Math.random() * 0.24) * speedFactor,
        radius: 1.4 + Math.random() * 2.4,
        hueColor,
        alpha: 0.35 + Math.random() * 0.45,
        phase: Math.random() * Math.PI * 2,
        twinkleSpeed: 0.015 + Math.random() * 0.025,
      };
    });

    let rafId = 0;
    let tick = 0;

    const renderFrame = () => {
      tick += 0.008 * stormBoost;
      ctx.clearRect(0, 0, width, height);

      // Subtle drifting aurora curtains near the top sky band
      ctx.save();
      ctx.globalCompositeOperation = 'screen';
      for (let band = 0; band < 3; band += 1) {
        const baseY = height * (0.11 + band * 0.09);
        const shiftX = Math.sin(tick * (0.7 + band * 0.25) + band) * width * 0.08;
        const grad = ctx.createLinearGradient(0, baseY - 120, width, baseY + 140);
        const opacity = (0.045 + band * 0.012) * southwardGlow;
        grad.addColorStop(0, `rgba(52, 211, 153, ${opacity})`);
        grad.addColorStop(0.45, `rgba(56, 189, 248, ${opacity * 1.15})`);
        grad.addColorStop(0.75, `rgba(167, 139, 250, ${opacity * 0.95})`);
        grad.addColorStop(1, 'rgba(3, 5, 9, 0)');

        ctx.beginPath();
        ctx.moveTo(0, baseY);
        for (let x = 0; x <= width; x += Math.max(48, Math.floor(width / 16))) {
          const wave =
            Math.sin(x * 0.0035 + tick + band * 1.4) * 34 +
            Math.cos(x * 0.002 - tick * 0.6) * 18;
          ctx.lineTo(x + shiftX * 0.15, baseY + wave);
        }
        ctx.lineTo(width, baseY + 190);
        ctx.lineTo(0, baseY + 190);
        ctx.closePath();
        ctx.fillStyle = grad;
        ctx.fill();
      }

      // Colorful glowing flying solar-wind particles
      for (const p of particles) {
        p.x += p.vx;
        p.y += p.vy + Math.sin(tick + p.phase) * 0.18;
        p.phase += p.twinkleSpeed;

        if (p.x > width + 24) p.x = -24;
        if (p.y < -24) p.y = height + 24;
        if (p.y > height + 24) p.y = -24;

        const pulse = 0.65 + 0.35 * Math.sin(p.phase);
        const glowRadius = p.radius * (5.2 * stormBoost);
        const alpha = p.alpha * pulse;

        const glow = ctx.createRadialGradient(p.x, p.y, 0, p.x, p.y, glowRadius);
        glow.addColorStop(0, `rgba(${p.hueColor}, ${Math.min(0.9, alpha * 0.95)})`);
        glow.addColorStop(0.35, `rgba(${p.hueColor}, ${alpha * 0.36})`);
        glow.addColorStop(1, `rgba(${p.hueColor}, 0)`);

        ctx.beginPath();
        ctx.arc(p.x, p.y, glowRadius, 0, Math.PI * 2);
        ctx.fillStyle = glow;
        ctx.fill();

        ctx.beginPath();
        ctx.arc(p.x, p.y, p.radius * 0.85, 0, Math.PI * 2);
        ctx.fillStyle = `rgba(244, 243, 239, ${Math.min(0.85, alpha)})`;
        ctx.fill();
      }
      ctx.restore();

      if (!document.hidden) {
        rafId = window.requestAnimationFrame(renderFrame);
      } else {
        rafId = window.setTimeout(() => {
          rafId = window.requestAnimationFrame(renderFrame);
        }, 450) as unknown as number;
      }
    };

    let isReduced = Boolean(motionQuery?.matches);
    const onMotionChange = (e: MediaQueryListEvent) => {
      isReduced = e.matches;
      if (isReduced) {
        ctx.clearRect(0, 0, canvas.width, canvas.height);
        window.cancelAnimationFrame(rafId);
        window.clearTimeout(rafId);
      } else {
        rafId = window.requestAnimationFrame(renderFrame);
      }
    };
    motionQuery?.addEventListener?.('change', onMotionChange);

    window.addEventListener('resize', resize);
    if (!isReduced) {
      rafId = window.requestAnimationFrame(renderFrame);
    }

    return () => {
      motionQuery?.removeEventListener?.('change', onMotionChange);
      window.removeEventListener('resize', resize);
      window.cancelAnimationFrame(rafId);
      window.clearTimeout(rafId);
    };
  }, [enabled, solarWindSpeed, bzNt, gLevel]);

  if (!enabled) return null;

  return (
    <div aria-hidden="true" className="pointer-events-none fixed inset-0 z-0 overflow-hidden">
      <div className="cd-aurora-ribbon absolute -top-24 inset-x-0 h-[420px]" />
      <canvas ref={canvasRef} className="absolute inset-0 w-full h-full opacity-85" />
    </div>
  );
};
