export const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
const exits = new WeakMap();

export function cancelExit(element) {
  var pending = exits.get(element);
  if (pending) pending();
}

export function afterExit(element, done) {
  if (!element || exits.has(element)) return;
  if (reducedMotion.matches) { done(); return; }
  element.classList.add('is-closing');
  var timer;
  function cancel() {
    clearTimeout(timer);
    exits.delete(element);
    element.removeEventListener('animationend', ended);
    element.classList.remove('is-closing');
  }
  function finish() {
    cancel();
    done();
  }
  function ended(event) { if (event.target === element) finish(); }
  element.addEventListener('animationend', ended);
  timer = setTimeout(finish, 180);
  exits.set(element, cancel);
}
