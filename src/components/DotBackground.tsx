import { useEffect, useRef } from 'react';
import { useReducedMotion } from '../hooks/useReducedMotion';

const SPACING = 32;
const INFLUENCE_RADIUS = 170;
const MAX_PUSH = 6;

/**
 * Faint monochrome dot-grid background that subtly responds to pointer motion.
 * Renders statically when prefers-reduced-motion is enabled.
 */
export function DotBackground() {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const reducedMotion = useReducedMotion();

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    let width = window.innerWidth;
    let height = window.innerHeight;
    let rafId = 0;

    // Smoothly interpolated pointer coordinates and field strength
    const target = { x: -9999, y: -9999, strength: 0 };
    const current = { x: -9999, y: -9999, strength: 0 };

    const draw = () => {
      ctx.clearRect(0, 0, width, height);

      const cols = Math.ceil(width / SPACING) + 1;
      const rows = Math.ceil(height / SPACING) + 1;
      const offsetX = (width - (cols - 1) * SPACING) / 2;
      const offsetY = (height - (rows - 1) * SPACING) / 2;

      const rSq = INFLUENCE_RADIUS * INFLUENCE_RADIUS;
      const activeStrength = !reducedMotion ? current.strength : 0;

      for (let r = 0; r < rows; r += 1) {
        const by = offsetY + r * SPACING;
        for (let c = 0; c < cols; c += 1) {
          const bx = offsetX + c * SPACING;
          let x = bx;
          let y = by;
          let alpha = 0.28;
          let radius = 1;

          if (activeStrength > 0.005) {
            const dx = bx - current.x;
            const dy = by - current.y;
            const distSq = dx * dx + dy * dy;
            if (distSq < rSq && distSq > 0.001) {
              const dist = Math.sqrt(distSq);
              const t = 1 - dist / INFLUENCE_RADIUS;
              const eased = t * t * activeStrength;
              const push = eased * MAX_PUSH;
              x += (dx / dist) * push;
              y += (dy / dist) * push;
              alpha = 0.28 + eased * 0.28;
              radius = 1 + eased * 0.55;
            }
          }

          ctx.fillStyle = `rgba(115, 115, 115, ${alpha.toFixed(3)})`;
          ctx.beginPath();
          ctx.arc(x, y, radius, 0, Math.PI * 2);
          ctx.fill();
        }
      }
    };

    const resize = () => {
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      width = window.innerWidth;
      height = window.innerHeight;
      canvas.width = Math.round(width * dpr);
      canvas.height = Math.round(height * dpr);
      canvas.style.width = `${width}px`;
      canvas.style.height = `${height}px`;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      draw();
    };

    const tick = () => {
      rafId = 0;
      const dx = target.x - current.x;
      const dy = target.y - current.y;
      const ds = target.strength - current.strength;
      current.x += dx * 0.11;
      current.y += dy * 0.11;
      current.strength += ds * 0.09;
      draw();

      if (
        Math.abs(dx) > 0.35 ||
        Math.abs(dy) > 0.35 ||
        Math.abs(ds) > 0.006
      ) {
        rafId = window.requestAnimationFrame(tick);
      } else {
        current.strength = target.strength;
        draw();
      }
    };

    const scheduleTick = () => {
      if (reducedMotion || rafId) return;
      rafId = window.requestAnimationFrame(tick);
    };

    const onPointerMove = (e: PointerEvent) => {
      if (reducedMotion || e.pointerType === 'touch') return;
      if (current.strength < 0.01 && target.strength === 0) {
        current.x = e.clientX;
        current.y = e.clientY;
      }
      target.x = e.clientX;
      target.y = e.clientY;
      target.strength = 1;
      scheduleTick();
    };

    const onPointerLeave = () => {
      target.strength = 0;
      scheduleTick();
    };

    resize();
    window.addEventListener('resize', resize);
    if (!reducedMotion) {
      window.addEventListener('pointermove', onPointerMove, { passive: true });
      document.addEventListener('pointerleave', onPointerLeave);
    }

    return () => {
      if (rafId) window.cancelAnimationFrame(rafId);
      window.removeEventListener('resize', resize);
      window.removeEventListener('pointermove', onPointerMove);
      document.removeEventListener('pointerleave', onPointerLeave);
    };
  }, [reducedMotion]);

  return <canvas ref={canvasRef} className="dot-background" aria-hidden="true" />;
}
