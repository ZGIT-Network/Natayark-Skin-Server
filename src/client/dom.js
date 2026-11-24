export function qs(selector, root = document) {
  return root.querySelector(selector);
}

export function qsa(selector, root = document) {
  return Array.from(root.querySelectorAll(selector));
}

export function listenWith(signal) {
  return (target, event, handler, options) => {
    const attributes = typeof options === 'boolean' ? { capture: options } : options;
    target?.addEventListener(event, handler, { ...attributes, signal });
  };
}
