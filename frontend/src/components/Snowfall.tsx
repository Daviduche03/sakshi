import { useEffect, useRef } from 'react';

interface Flake {
  x: number;
  y: number;
  r: number;
  speed: number;
  drift: number;
  phase: number;
  opacity: number;
}

/**
 * Ambient falling snow (canvas, pointer-events-none).
 * Respects prefers-reduced-motion: renders nothing.
 */
export default function Snowfall() {
  const ref = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = ref.current;
    if (!canvas) return;
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;

    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    let flakes: Flake[] = [];
    let raf = 0;
    let w = 0;
    let h = 0;

    const spawn = (initial: boolean): Flake => ({
      x: Math.random() * w,
      y: initial ? Math.random() * h : -6,
      r: 0.3 + Math.random() * 0.7,
      speed: 0.35 + Math.random() * 1.1,
      drift: 0.4 + Math.random() * 1.2,
      phase: Math.random() * Math.PI * 2,
      opacity: 0.18 + Math.random() * 0.35,
    });

    const resize = () => {
      const rect = canvas.getBoundingClientRect();
      w = Math.max(1, rect.width);
      h = Math.max(1, rect.height);
      canvas.width = w;
      canvas.height = h;
      const count = Math.min(80, Math.max(30, Math.floor(w / 22)));
      flakes = Array.from({ length: count }, () => spawn(true));
    };

    const tick = () => {
      ctx.clearRect(0, 0, w, h);
      for (let i = 0; i < flakes.length; i++) {
        const f = flakes[i];
        f.phase += 0.008;
        f.y += f.speed;
        f.x += Math.sin(f.phase) * f.drift * 0.4;
        if (f.y > h + 6) flakes[i] = spawn(false);
        if (f.x > w + 6) f.x = -6;
        if (f.x < -6) f.x = w + 6;
        ctx.globalAlpha = f.opacity;
        ctx.fillStyle = '#ffffff';
        ctx.beginPath();
        ctx.arc(f.x, f.y, f.r, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.globalAlpha = 1;
      raf = requestAnimationFrame(tick);
    };

    resize();
    tick();
    window.addEventListener('resize', resize);
    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener('resize', resize);
    };
  }, []);

  return (
    <canvas
      ref={ref}
      aria-hidden="true"
      className="pointer-events-none absolute inset-0 h-full w-full [clip-path:inset(0_round_0.75rem)]"
    />
  );
}
