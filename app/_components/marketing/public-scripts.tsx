/**
 * The public face's progressive enhancement, as one inline script.
 *
 * Deliberately NOT a client component. Everything it does is presentational
 * (reveal-on-scroll, a condensed sticky header) and needs no React state, so
 * shipping a hydration bundle for it would be a self-inflicted wound on the
 * one route where bundle size is most visible.
 *
 * The important invariant: this script is the ONLY thing that stamps
 * `.mk-js` on <html>, and app/landing.css hides `[data-reveal="pending"]`
 * ONLY under `.mk-js`. So the hidden start state and the code that clears it
 * ship together — no JS, no hiding; reduced motion, no hiding. There is no
 * arrangement where a visitor is left staring at invisible content.
 *
 * It runs synchronously, before the revealable markup below it is parsed, so
 * there is no flash of visible-then-hidden content.
 */
const script = `(function(){
  try {
    var d = document, root = d.documentElement;
    if (window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    root.classList.add('mk-js');
    var start = function(){
      var els = d.querySelectorAll('[data-reveal="pending"]');
      if (!('IntersectionObserver' in window)) {
        for (var i = 0; i < els.length; i++) els[i].setAttribute('data-reveal', 'in');
        return;
      }
      var io = new IntersectionObserver(function(entries){
        entries.forEach(function(e){
          if (!e.isIntersecting) return;
          e.target.setAttribute('data-reveal', 'in');
          io.unobserve(e.target);
        });
      }, { rootMargin: '0px 0px -12% 0px', threshold: 0.15 });
      for (var j = 0; j < els.length; j++) io.observe(els[j]);

      // Failsafe. The claim above — that no visitor is ever left staring at
      // invisible content — is only true if every observer callback actually
      // fires. An element that is never intersected (hidden tab panel that
      // later becomes visible, a browser that throttles the callback, a
      // layout that keeps it under the -12% root margin) would otherwise
      // stay at opacity 0 permanently. After 3s, reveal whatever is left:
      // the animation is decoration, the content is not.
      setTimeout(function(){
        var left = d.querySelectorAll('[data-reveal="pending"]');
        for (var k = 0; k < left.length; k++) left[k].setAttribute('data-reveal', 'in');
      }, 3000);

      var sentinel = d.getElementById('mk-scroll-sentinel');
      var header = d.getElementById('mk-header');
      if (sentinel && header && 'IntersectionObserver' in window) {
        new IntersectionObserver(function(entries){
          header.setAttribute('data-stuck', String(!entries[0].isIntersecting));
        }, { threshold: 0 }).observe(sentinel);
      }
    };
    if (d.readyState === 'loading') d.addEventListener('DOMContentLoaded', start);
    else start();
  } catch (e) {}
})();`;

export default function PublicScripts() {
  return <script dangerouslySetInnerHTML={{ __html: script }} />;
}
