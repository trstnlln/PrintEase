const pullDistance = 64;
const mobileViewport = "(max-width: 800px)";

export function bindPullRefresh(root, available, refresh) {
  let gesture;
  const prompt = text => {
    const indicator = root.querySelector(".pull-refresh-status");
    if (!indicator) return;
    indicator.textContent = text;
    indicator.hidden = !text;
  };
  const cancel = () => {
    if (gesture?.pulling) prompt("");
    gesture = null;
  };
  const start = event => {
    cancel();
    if (event.touches.length !== 1 || !window.matchMedia(mobileViewport).matches || !available()) return;
    const region = event.target.closest?.(".workspace");
    if (!region || region.scrollTop > 1 ||
        event.target.closest("input, select, textarea, [contenteditable], .service-messages")) return;
    const touch = event.touches[0];
    gesture = { region, id: touch.identifier, x: touch.clientX, y: touch.clientY };
  };
  const move = event => {
    if (!gesture) return;
    const touch = event.touches[0];
    if (event.touches.length !== 1 || touch.identifier !== gesture.id ||
        !gesture.region.isConnected || gesture.region.scrollTop > 1 || !available()) return cancel();
    const down = touch.clientY - gesture.y;
    const across = Math.abs(touch.clientX - gesture.x);
    if (!gesture.pulling) {
      if (down < -8 || across > 10 && across >= down) return cancel();
      if (down < 8 || across >= down || !event.cancelable) return;
      gesture.pulling = true;
    }
    if (event.cancelable) event.preventDefault();
    const ready = down >= pullDistance;
    if (gesture.ready !== ready) {
      gesture.ready = ready;
      prompt(ready ? "Release to refresh" : "Pull to refresh");
    }
  };
  const end = event => {
    const ready = gesture?.ready && gesture.region.isConnected && !event.touches.length && available();
    cancel();
    if (ready) refresh();
  };
  root.addEventListener("touchstart", start, { passive: true });
  root.addEventListener("touchmove", move, { passive: false });
  root.addEventListener("touchend", end, { passive: true });
  root.addEventListener("touchcancel", cancel, { passive: true });
  return () => {
    cancel();
    root.removeEventListener("touchstart", start);
    root.removeEventListener("touchmove", move);
    root.removeEventListener("touchend", end);
    root.removeEventListener("touchcancel", cancel);
  };
}
