import { useEffect, useRef } from "react";

const PHOTO_OFFSET_X = 12;
const PHOTO_OFFSET_Y = 10;
const GLOW_OFFSET = 16.2;

export default function ParallaxBackground() {
  const photoRef = useRef<HTMLDivElement>(null);
  const glowRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const photo = photoRef.current;
    const glow = glowRef.current;
    if (!photo || !glow) return;

    const reduceQuery = window.matchMedia("(prefers-reduced-motion: reduce)");
    let reduced = reduceQuery.matches;
    let raf: number | null = null;
    const target = { x: 0, y: 0 };
    const current = { x: 0, y: 0 };

    const render = () => {
      photo.style.transform = `translate3d(${(current.x * PHOTO_OFFSET_X).toFixed(2)}px, ${(
        current.y * PHOTO_OFFSET_Y
      ).toFixed(2)}px, 0)`;
      glow.style.transform = `translate3d(${(current.x * GLOW_OFFSET).toFixed(2)}px, ${(
        current.y * GLOW_OFFSET
      ).toFixed(2)}px, 0)`;
    };

    const clearTransforms = () => {
      if (raf !== null) {
        window.cancelAnimationFrame(raf);
        raf = null;
      }
      target.x = 0;
      target.y = 0;
      current.x = 0;
      current.y = 0;
      photo.style.transform = "";
      glow.style.transform = "";
    };

    const tick = () => {
      raf = null;
      current.x += (target.x - current.x) * 0.14;
      current.y += (target.y - current.y) * 0.14;

      const settledX = Math.abs(target.x - current.x) < 0.0005;
      const settledY = Math.abs(target.y - current.y) < 0.0005;
      if (settledX) current.x = target.x;
      if (settledY) current.y = target.y;

      render();

      if (!settledX || !settledY) {
        raf = window.requestAnimationFrame(tick);
      }
    };

    const kick = () => {
      if (reduced) {
        clearTransforms();
        return;
      }
      if (raf === null) raf = window.requestAnimationFrame(tick);
    };

    const center = () => {
      target.x = 0;
      target.y = 0;
      kick();
    };

    const onPointerMove = (event: PointerEvent) => {
      if (reduced) return;
      if (event.pointerType === "touch") {
        center();
        return;
      }

      const width = window.innerWidth || 1;
      const height = window.innerHeight || 1;
      const nx = Math.max(-1, Math.min(1, (event.clientX / width - 0.5) * 2));
      const ny = Math.max(-1, Math.min(1, (event.clientY / height - 0.5) * 2));
      target.x = nx;
      target.y = ny;
      kick();
    };

    const onReduceChange = () => {
      reduced = reduceQuery.matches;
      if (reduced) clearTransforms();
    };

    if (reduced) {
      clearTransforms();
    }

    window.addEventListener("pointermove", onPointerMove, { passive: true });
    window.addEventListener("blur", center);
    window.addEventListener("pointercancel", center);
    document.documentElement.addEventListener("mouseleave", center);
    document.addEventListener("pointerleave", center, true);
    reduceQuery.addEventListener("change", onReduceChange);

    return () => {
      window.removeEventListener("pointermove", onPointerMove);
      window.removeEventListener("blur", center);
      window.removeEventListener("pointercancel", center);
      document.documentElement.removeEventListener("mouseleave", center);
      document.removeEventListener("pointerleave", center, true);
      reduceQuery.removeEventListener("change", onReduceChange);
      if (raf !== null) window.cancelAnimationFrame(raf);
    };
  }, []);

  return (
    <div className="background" aria-hidden="true">
      <div className="bg-photo" ref={photoRef}>
        <img
          className="bg-photo__image bg-photo__image--dark"
          src="/bg.avif"
          alt=""
          draggable={false}
          decoding="async"
          fetchPriority="high"
        />
        <img
          className="bg-photo__image bg-photo__image--light"
          src="/bg-light.avif"
          alt=""
          draggable={false}
          decoding="async"
        />
      </div>
      <div className="bg-scrim bg-scrim--dark" />
      <div className="bg-scrim bg-scrim--light" />
      <div className="bg-glow-layer" ref={glowRef}>
        <div className="bg-glow bg-glow--dark" />
        <div className="bg-glow bg-glow--light" />
      </div>
    </div>
  );
}
