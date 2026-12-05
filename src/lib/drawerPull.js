import { ref } from 'vue';

// A phone's drawer pulled by a finger, in from the screen's edge or back out (useDrawerSwipes takes the swipes): the side
// panel from the right, the settings from the left. pulled is how far it's out, in px, from the finger's first move till
// it has settled, never more than all of it (size()). Let go, it carries on as the finger was going, slowing as something
// with weight would, and settles open or shut: shut if the finger stopped short of half of it, or was going back when it
// let go, however far it had come. settled(open) is told which, once it's still; pulled is null again then.
const STIFF = 0.018;   // the spring's (per ms): about 400 ms to settle from still
const AHEAD = 150;     // ms: where the finger's speed would carry it this long after, it's let go there

export function drawerPull(size, settled) {
  const pulled = ref(null);
  let frame = 0;
  return {
    pulled,
    size,
    pull(px) {
      cancelAnimationFrame(frame);
      pulled.value = Math.min(size(), Math.max(0, px));
    },
    // speed: the finger's, in px/ms, opening it positive. A spring stopping just short of overshoot (critically
    // damped) takes it from where it is, at that speed, to where it goes.
    release(speed) {
      if (pulled.value === null) return;
      const all = size(), from = pulled.value;
      const open = from + speed * AHEAD > all / 2, to = open ? all : 0;
      const done = () => {
        pulled.value = null;
        settled(open);
      };
      if (matchMedia('(prefers-reduced-motion: reduce)').matches) return done();
      const start = performance.now(), gap = from - to;
      const step = (now) => {
        const t = now - start, off = (gap + (speed + STIFF * gap) * t) * Math.exp(-STIFF * t);
        if (Math.abs(off) < 0.5 && t > 50) return done();
        pulled.value = Math.min(all, Math.max(0, to + off));
        frame = requestAnimationFrame(step);
      };
      frame = requestAnimationFrame(step);
    },
  };
}
