// Endast den lokalt paketerade vyn får en förbindelse till sitt eget fönster.
const frame = window.frameElement;
if (frame?.terminal) {
  const host = frame.terminal;
  const mode = () => {
    document.documentElement.dataset.mode = frame.dataset.mode;
    window.dispatchEvent(new Event("seeberg-theme"));
  };
  mode();
  new MutationObserver(mode).observe(frame, { attributes: true, attributeFilter: ["data-mode"] });
  window.seeberg = {
    section: (name, id) => host.section?.(name, id),
    call: (name, data) => host.call(name, data),
    go: (...args) => host.go(...args),
    notify: (text) => host.notify(text),
    hidden: () => frame.hidden || document.hidden,
    ready: (fn) => {
      mode();
      host.ready(fn);
    },
  };
  document.addEventListener(
    "keydown",
    (event) => {
      if (
        ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "k") ||
        (event.altKey && /^[0-9aA]$/.test(event.key))
      ) {
        event.preventDefault();
        event.stopImmediatePropagation();
        host.shortcut(event.key);
      }
    },
    true,
  );
  document.addEventListener(
    "click",
    (event) => {
      const link = event.target.closest("a[href]");
      if (!link) return;
      const url = new URL(link.href);
      if (link.download !== "" || link.hasAttribute("download")) {
        link.href = "/studio/exempel.csv";
        return;
      }
      event.preventDefault();
      if (url.origin !== location.origin) {
        if (url.protocol === "https:") host.link(url.href);
        return;
      }
      if (url.pathname.startsWith("/studio/")) url.pathname = url.pathname.slice(7);
      const match = url.hash.match(/^#kallor-(\d{1,8})$/);
      if (match) return host.go("sources", match[1]);
      if (url.pathname === "/bevakning")
        return host.go(
          ["trial", "live", "forward", "reports"].includes(url.hash.slice(1))
            ? url.hash.slice(1)
            : "watch",
        );
      const idea = url.hash.match(/^#ny\.(\d{1,8})$/);
      if (url.pathname === "/ideer") return idea ? host.go("idea", idea[1]) : host.go("journal");
      if (url.pathname === "/studier") return host.go("breadth");
      if (url.pathname === "/") return host.go("connect");
      if (url.pathname === "/produkt") host.go("market");
    },
    true,
  );
}
