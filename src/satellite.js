/* A viewport renderer for Esri World Imagery. Only request tiles that intersect
   the current view. All network caching follows the origin's HTTP headers. */
(() => {
  const source =
    "https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/";
  const wrap = (v, n) => ((v % n) + n) % n;
  const tile = (z, x, y) => ({
    z,
    x: wrap(x, 2 ** z),
    y,
    key: z + "/" + y + "/" + wrap(x, 2 ** z),
  });
  const parent = ({ z, x, y }) => tile(z - 1, x >> 1, y >> 1);
  const block = ({ z, x, y }) =>
    z + "/" + (y - (y % 16)) + "/" + (x - (x % 16)) + "/16/16";
  const noData = new Map(),
    coverage = new Map(),
    images = new Map();
  const phone = matchMedia("(max-width:740px)").matches;
  const maxDecoded = phone ? 128 : 320;
  function remember(map, key, value, limit) {
    map.delete(key);
    map.set(key, value);
    if (map.size > limit) map.delete(map.keys().next().value);
  }
  function missing(t) {
    if (noData.get(t.key) > Date.now()) return true;
    const grid = coverage.get(block(t));
    return (
      grid?.until > Date.now() &&
      grid.bits?.[16 * (t.y % 16) + (t.x % 16)] === 0
    );
  }
  function visible(view, z) {
    const side = 256 * 2 ** (view.zoom - z),
      n = 2 ** z,
      result = [];
    const { left, top, w, h } = view;
    const firstRow = Math.max(0, Math.floor(top / side)),
      endRow = Math.min(n, Math.ceil((top + h) / side));
    for (let y = firstRow; y < endRow; y++) {
      for (
        let x = Math.floor(left / side);
        x < Math.ceil((left + w) / side);
        x++
      ) {
        let dx = x * side - left,
          dy = y * side - top;
        result.push({
          ...tile(z, x, y),
          dx,
          dy,
          side,
          dist: (dx + side / 2 - w / 2) ** 2 + (dy + side / 2 - h / 2) ** 2,
        });
      }
    }
    return result.sort((a, b) => a.dist - b.dist);
  }
  async function bitmap(t, signal) {
    const r = await fetch(source + "tile/" + t.key + "?blankTile=false", {
      signal,
      credentials: "omit",
    });
    if (!r.ok || r.headers.get("blank-tile") === "true")
      throw Error("Missing image");
    const blob = await r.blob();
    if (!blob.type.startsWith("image/")) throw Error("Unexpected image type");
    if (typeof createImageBitmap === "function") {
      try {
        return await createImageBitmap(blob);
      } catch {}
    }
    const img = new Image();
    img.src = URL.createObjectURL(blob);
    try {
      await img.decode();
      return img;
    } finally {
      URL.revokeObjectURL(img.src);
    }
  }
  const Satellite = L.Layer.extend({
    onAdd(map) {
      this.canvas = L.DomUtil.create("canvas", "sat", map.getPane("tilePane"));
      this.canvas.setAttribute("aria-hidden", "true");
      this.ctx = this.canvas.getContext("2d", { alpha: false });
      this.running = new Map();
      this.plans = new Map();
      this.active = true;
      this.change();
    },
    getEvents() {
      return {
        move: this.change,
        resize: this.change,
        viewreset: this.change,
        moveend: this.change,
      };
    },
    onRemove() {
      this.active = false;
      cancelAnimationFrame(this.frame);
      clearTimeout(this.idle);
      clearTimeout(this.retry);
      for (const req of this.running.values()) req.abort();
      this.canvas.remove();
      this.canvas.width = this.canvas.height = 1;
    },
    change() {
      const map = this._map,
        { x: w, y: h } = map.getSize();
      if (!w || !h) return;
      const { x: left, y: top } = map.getPixelBounds().min,
        zoom = map.getZoom();
      const z = Math.min(17, Math.round(zoom));
      const dpr = Math.min(
        2,
        Math.max(1, window.devicePixelRatio || 1),
        Math.sqrt(10000000 / (w * h)),
      );
      this.view = { w, h, left, top, zoom, z, dpr };
      L.DomUtil.setPosition(
        this.canvas,
        map.containerPointToLayerPoint([0, 0]),
      );
      this.canvas.style.width = w + "px";
      this.canvas.style.height = h + "px";
      if (this.canvas.width !== Math.round(w * dpr))
        this.canvas.width = Math.round(w * dpr);
      if (this.canvas.height !== Math.round(h * dpr))
        this.canvas.height = Math.round(h * dpr);
      this.settled = false;
      clearTimeout(this.idle);
      this.idle = setTimeout(() => {
        this.settled = true;
        this.schedule();
      }, 165);
      this.schedule();
    },
    schedule() {
      if (!this.active || this.frame) return;
      this.frame = requestAnimationFrame(() => {
        this.frame = 0;
        this.render();
      });
    },
    render() {
      const v = this.view,
        { z, dpr } = v;
      const ctx = this.ctx;
      ctx.fillStyle = "#112d48";
      ctx.fillRect(0, 0, this.canvas.width, this.canvas.height);
      ctx.imageSmoothingEnabled = true;
      const plans = new Map();
      const keep = new Set();
      // Paint every zoom level back to front so a missing child can never
      // obscure its parent, even at mixed coverage boundaries.
      for (let depth = 0; depth <= Math.min(18, z + 2); depth++) {
        for (const t of visible(v, depth)) {
          const img = images.get(t.key);
          if (!img) continue;
          keep.add(t.key);
          const x = Math.round(t.dx * dpr),
            y = Math.round(t.dy * dpr);
          const right = Math.round((t.dx + t.side) * dpr),
            bottom = Math.round((t.dy + t.side) * dpr);
          if (right <= x || bottom <= y) continue;
          if (depth < z - 3) {
            const x1 = Math.max(0, x),
              y1 = Math.max(0, y);
            const w = Math.min(this.canvas.width, right) - x1,
              h = Math.min(this.canvas.height, bottom) - y1;
            const sx = 256 / (right - x),
              sy = 256 / (bottom - y);
            if (w > 0 && h > 0)
              ctx.drawImage(
                img,
                (x1 - x) * sx,
                (y1 - y) * sy,
                w * sx,
                h * sy,
                x1,
                y1,
                w,
                h,
              );
          } else ctx.drawImage(img, x, y, right - x, bottom - y);
        }
      }
      const request = (t, priority) => {
        if (images.has(t.key) || plans.has(t.key) || missing(t)) return;
        if (t.z >= 16) {
          const id = block(t);
          if (!(coverage.get(id)?.until > Date.now())) {
            plans.set("grid/" + id, { grid: id, priority: priority - 0.5 });
            return;
          }
        }
        plans.set(t.key, { t, priority });
      };
      for (const t of visible(v, z)) {
        if (images.has(t.key)) continue;
        let best = t;
        while (best.z > 0 && missing(best)) best = parent(best);
        if (images.has(best.key)) continue;
        let p = parent(t);
        while (p.z > 0 && !images.has(p.key)) p = parent(p);
        if (!images.has(p.key)) {
          let quick = parent(parent(t));
          while (quick.z > 0 && missing(quick)) quick = parent(quick);
          request(quick, 0);
        }
        // If we already have a preview, rapid zoom steps need no extra work.
        if (this.settled || !images.has(p.key) || this.running.has(best.key))
          request(best, 1);
      }
      // Limit secondary requests while scrolling. Preserve the previous
      // high-density level on settled views and skip unavailable districts.
      if (this.settled) {
        for (const t of visible(v, z + 1)) request(t, 3);
      }
      if (images.size > maxDecoded) {
        // Retain recent zoom levels before old, unrelated views.
        for (const key of keep) {
          const img = images.get(key);
          images.delete(key);
          images.set(key, img);
        }
      }
      this.plans = plans;
      for (const [key, req] of this.running) {
        if (!plans.has(key)) req.abort();
      }
      // Never evict the current frame to make room for a previous one.
      for (const [key, img] of images) {
        if (images.size <= maxDecoded) break;
        if (keep.has(key)) continue;
        img.close?.();
        images.delete(key);
      }
      this.pump();
    },
    pump() {
      const limit = phone ? 6 : 9;
      for (const [key, job] of [...this.plans].sort(
        (a, b) => a[1].priority - b[1].priority,
      )) {
        if (this.running.size >= limit) break;
        if (this.running.has(key)) continue;
        this.plans.delete(key);
        const controller = new AbortController();
        this.running.set(key, controller);
        this.load(key, job, controller);
      }
    },
    async load(key, { t, grid }, controller) {
      const signal = controller.signal;
      let timeout = false;
      const timer = setTimeout(
        () => {
          timeout = true;
          controller.abort();
        },
        grid ? 1600 : 7000,
      );
      try {
        if (grid) {
          const r = await fetch(source + "tilemap/" + grid + "?f=json", {
            signal,
            credentials: "omit",
          });
          const a = await r.json();
          if (
            !r.ok ||
            a.adjusted ||
            a.valid === false ||
            a.data?.length !== 256
          )
            throw Error("Coverage unknown");
          if (!signal.aborted)
            remember(
              coverage,
              grid,
              { bits: a.data, until: Date.now() + 3600000 },
              128,
            );
        } else {
          const img = await bitmap(t, signal);
          if (signal.aborted || !this.active) {
            img.close?.();
            return;
          }
          images.set(key, img);
        }
      } catch {
        if (this.active && (!signal.aborted || timeout)) {
          if (grid)
            remember(coverage, grid, { until: Date.now() + 60000 }, 128);
          else {
            remember(noData, key, Date.now() + 30000, 1024);
            if (!this.retry)
              this.retry = setTimeout(() => {
                this.retry = null;
                this.schedule();
              }, 31000);
          }
        }
      } finally {
        clearTimeout(timer);
        this.running.delete(key);
        if (this.active) this.schedule();
      }
    },
  });
  window.geowatchSatellite = () => new Satellite();
})();
