// Scroll effects for the landing page, without hijacking the scroll:
//  - reveal:   elements with [data-reveal] get the class "is-in" the first time they enter the viewport;
//  - parallax: elements with [data-parallax] get a CSS variable --p in [-1, 1] (where they are on screen);
//  - progress: the root element gets --progress in [0, 1] (how far down the page we are).
// CSS does the drawing. With "prefers-reduced-motion: reduce" nothing moves: everything is shown at once.
import { useEffect } from 'react';

export function useScrollFx(rootRef, deps = []) {
  useEffect(() => {
    const root = rootRef.current;
    if (!root) return undefined;
    const reduced = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    const revealItems = [...root.querySelectorAll('[data-reveal]')];

    if (reduced || !('IntersectionObserver' in window)) {
      revealItems.forEach((el) => el.classList.add('is-in'));
      return undefined;
    }
    root.classList.add('fx-on'); // only now may CSS hide the not-yet-revealed elements

    const revealObserver = new IntersectionObserver((entries) => {
      for (const entry of entries) {
        if (!entry.isIntersecting) continue;
        entry.target.classList.add('is-in');
        revealObserver.unobserve(entry.target);
      }
    }, { rootMargin: '0px 0px -12% 0px', threshold: 0.08 });
    revealItems.forEach((el) => revealObserver.observe(el));

    // Parallax only for elements near the viewport; the observer keeps that list short.
    const near = new Set();
    const nearObserver = new IntersectionObserver((entries) => {
      for (const entry of entries) {
        if (entry.isIntersecting) near.add(entry.target);
        else near.delete(entry.target);
      }
      schedule();
    }, { rootMargin: '20% 0px 20% 0px' });
    root.querySelectorAll('[data-parallax]').forEach((el) => nearObserver.observe(el));

    let frame = 0;
    const update = () => {
      frame = 0;
      const vh = window.innerHeight || 1;
      const doc = document.documentElement;
      const max = Math.max(1, doc.scrollHeight - vh);
      root.style.setProperty('--progress', Math.min(1, Math.max(0, window.scrollY / max)).toFixed(4));
      root.classList.toggle('is-scrolled', window.scrollY > 24);
      for (const el of near) {
        const rect = el.getBoundingClientRect();
        const p = ((rect.top + rect.height / 2) - vh / 2) / (vh / 2 + rect.height / 2);
        el.style.setProperty('--p', Math.min(1, Math.max(-1, p)).toFixed(4));
      }
    };
    function schedule() {
      if (!frame) frame = requestAnimationFrame(update);
    }
    window.addEventListener('scroll', schedule, { passive: true });
    window.addEventListener('resize', schedule, { passive: true });
    schedule();

    return () => {
      window.removeEventListener('scroll', schedule);
      window.removeEventListener('resize', schedule);
      if (frame) cancelAnimationFrame(frame);
      revealObserver.disconnect();
      nearObserver.disconnect();
      root.classList.remove('fx-on');
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, deps);
}
