// The simulator and some hosts can deliver the same physical tap in more than
// one event envelope. A duplicate TAP after a screen change would be
// dangerous (stop recording -> confirm send). Swipes stay repeatable; taps and
// double taps are de-duplicated inside a short window.

export function createInputGate({ windowMs = 350, now = () => Date.now() } = {}) {
  let lastType = null;
  let lastAt = 0;
  return function accept(action) {
    if (action === 'swipe_up' || action === 'swipe_down') return true;
    const at = now();
    if (action === lastType && at - lastAt < windowMs) return false;
    lastType = action;
    lastAt = at;
    return true;
  };
}
