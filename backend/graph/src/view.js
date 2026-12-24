import * as T from "three";
const $ = (id) => document.getElementById(id);
const palette = {
  Service: ["#7bafff", "Boxes"],
  API: ["#49d7f4", "Globe"],
  Trace: ["#a388ff", "Waypoints"],
  Span: ["#55bfff", "Activity"],
  Error: ["#ff657e", "OctagonAlert"],
  Log: ["#ffbf5e", "ScrollText"],
  Metric: ["#41dfbb", "ChartNoAxesCombined"],
  Database: ["#eb88fe", "Database"],
  Code: ["#91dd79", "CodeXml"],
  Server: ["#95b6cf", "Server"],
  Issue: ["#fa8967", "TriangleAlert"],
  Heartbeat: ["#5bdfde", "HeartPulse"],
  Agent: ["#c19bff", "Bot"],
  Finding: ["#ff92ce", "ScanSearch"],
};
export const color = (k) => palette[k]?.[0] || "#fff",
  symbol = (k) => palette[k]?.[1] || "Circle";
const fixed = {
  Service: [-0.355, 0.012, -20],
  API: [-0.2, -0.264, 42],
  Trace: [-0.018, -0.013, 70],
  Span: [0.2, -0.1, 16],
  Error: [0.344, -0.342, 35],
  Log: [-0.058, 0.3, 18],
  Metric: [-0.34, 0.319, -44],
  Database: [0.26, 0.29, -54],
  Code: [0.37, 0.04, 25],
  Server: [-0.36, -0.31, 20],
  Agent: [0.145, 0.34, 22],
  Finding: [0.341, 0.136, 57],
  Issue: [0.09, -0.348, 22],
  Heartbeat: [-0.13, -0.34, 35],
};
const rand = (i) => {
  const a = Math.sin(i * 101.237) * 43371;
  return a - Math.floor(a);
};
export function createView({ icon, pick, edgePick }) {
  const space = $("space"),
    cv = $("links"),
    cx = cv.getContext("2d"),
    labels = $("nodes"),
    mini = $("mini"),
    mx = mini.getContext("2d");
  let renderer;
  try {
    renderer = new T.WebGLRenderer({
      canvas: $("gl"),
      alpha: true,
      antialias: true,
      powerPreference: "low-power",
    });
    renderer.setPixelRatio(Math.min(devicePixelRatio, 1.75));
  } catch {}
  const scene = new T.Scene(),
    camera = new T.PerspectiveCamera(40, 1, 1, 8000);
  const light = new T.DirectionalLight(0xfffaff, 2.7);
  light.position.set(-2, 4, 5);
  scene.add(light, new T.AmbientLight(0xe6eeff, 0.9));
  const sphere = new T.IcosahedronGeometry(1, 2),
    wire = new T.EdgesGeometry(new T.IcosahedronGeometry(1.25, 1)),
    ring = new T.TorusGeometry(1.55, 0.011, 5, 64);
  const materials = new Map(),
    objects = new Map(),
    saved = new Map();
  let W = 1,
    H = 1,
    graph = { nodes: [], edges: [] },
    selected = "",
    activeEdge = "",
    mode = "three",
    yaw = 0,
    pitch = 0,
    zoom = 1,
    dx = 0,
    dy = 0,
    drag = null,
    frame = false,
    positions = [],
    miniPoints = [],
    world = new Map(),
    matches = new Set(),
    labelList = [],
    edgeLabels = [];
  function cache(kind) {
    if (!materials.has(kind))
      materials.set(kind, [
        new T.MeshPhongMaterial({
          color: new T.Color(color(kind)).multiplyScalar(0.62),
          flatShading: true,
          shininess: 46,
          specular: 0x7d8da9,
        }),
        new T.LineBasicMaterial({
          color: color(kind),
          transparent: true,
          opacity: 0.54,
        }),
        new T.MeshBasicMaterial({
          color: color(kind),
          transparent: true,
          opacity: 0.74,
        }),
      ]);
    return materials.get(kind);
  }
  function build(n) {
    const g = new T.Group(),
      m = cache(n.kind);
    const body = new T.Mesh(sphere, m[0]);
    body.rotation.set(0.2, 0.5, 0.3);
    g.add(body);
    const cage = new T.LineSegments(wire, m[1]);
    cage.rotation.z = parseInt(n.id.slice(0, 2), 16);
    g.add(cage);
    if (["Agent", "Trace", "Service", "Finding"].includes(n.kind)) {
      const r = new T.Mesh(ring, m[2]);
      r.rotation.set(1.25, 0.21, n.kind === "Trace" ? 0.5 : 0.15);
      g.add(r);
    }
    scene.add(g);
    objects.set(n.id, g);
  }
  function schedule() {
    if (!frame) frame = requestAnimationFrame(draw);
  }
  function layout() {
    world.clear();
    const seen = {},
      dense = graph.nodes.length > 14;
    graph.nodes.forEach((n, i) => {
      let [x, y, z] = fixed[n.kind] || [0, 0, 0],
        j = seen[n.kind] || 0;
      seen[n.kind] = j + 1;
      if (n.kind === "Metric" && j === 1) {
        x = -0.36;
        y = -0.318;
        z = -4;
      } else if (j) {
        x += 0.12 * Math.cos(j * 2.4);
        y += 0.13 * Math.sin(j * 2.4);
      }
      if (dense) {
        const a = i * 2.39996,
          r = Math.sqrt((i + 1) / graph.nodes.length);
        x = 0.43 * r * Math.cos(a);
        y = 0.42 * r * Math.sin(a);
        z = rand(i) * 136 - 68;
      }
      let v = [x, y, z / 660];
      world.set(n.id, v);
    });
    // Local relaxation. Keep semantic anchors for sparse views.
    const arr = [...world.values()];
    for (let step = 0; step < 26; step++) {
      if (dense)
        for (const e of graph.edges) {
          const a = world.get(e.a),
            b = world.get(e.b);
          if (!a || !b) continue;
          for (const k of [0, 1]) {
            const d = (a[k] - b[k]) * 0.016;
            a[k] -= d;
            b[k] += d;
          }
        }
      for (let i = 0; i < arr.length; i++)
        for (let j = 0; j < i; j++) {
          const a = arr[i],
            b = arr[j],
            x = a[0] - b[0] || 0.0001,
            y = a[1] - b[1] || 0.0001,
            d = Math.hypot(x, y),
            min = dense ? Math.min(0.185, 1.06 / Math.sqrt(arr.length)) : 0.22;
          if (d < min) {
            let f = ((min - d) / d) * 0.48;
            a[0] += x * f;
            b[0] -= x * f;
            a[1] += y * f;
            b[1] -= y * f;
          }
        }
      for (const a of arr)
        for (let c = 0; c < 2; c++)
          a[c] = T.MathUtils.clamp(a[c], -0.402, 0.402);
    }
    for (const [id, pos] of saved) if (world.has(id)) world.set(id, pos);
  }
  function set(g, sel, edge, view, match) {
    if (mode !== view) {
      pitch = yaw = 0;
    }
    graph = g;
    selected = sel;
    activeEdge = edge;
    mode = view;
    matches = match;
    const ids = new Set(g.nodes.map((x) => x.id));
    for (const [id, o] of objects)
      if (!ids.has(id)) {
        scene.remove(o);
        objects.delete(id);
      }
    if (saved.size > 240) saved.clear();
    labels.replaceChildren();
    labelList = [];
    edgeLabels = [];
    for (const n of g.nodes) {
      if (!objects.has(n.id)) build(n);
      const b = document.createElement("button");
      b.className = "node" + (n.id === sel ? " current" : "");
      b.dataset.id = n.id;
      b.title = n.kind + " · " + n.label;
      b.setAttribute("aria-label", b.title);
      b.style.setProperty("--node", color(n.kind));
      b.innerHTML = icon(symbol(n.kind)) + '<span class="caption"></span>';
      b.lastChild.textContent = n.label.replaceAll("_", " ");
      b.onclick = (e) => {
        if (e.detail === 0) pick(n.id);
      };
      b.ondblclick = () => focus(n.id);
      labels.append(b);
      labelList.push(b);
    }
    for (const l of g.edges) {
      const el = document.createElement("button");
      el.className = "edge";
      el.textContent = l.rel.replaceAll("_", " ");
      el.title = l.why;
      if (l.mode === "derived") el.style.color = "#c6a3ff";
      el.onclick = () => edgePick(l.id);
      labels.append(el);
      edgeLabels.push(el);
    }
    layout();
    schedule();
  }
  function resize() {
    W = Math.max(1, space.clientWidth);
    H = Math.max(1, space.clientHeight);
    const dpr = Math.min(devicePixelRatio, 2);
    cv.width = W * dpr;
    cv.height = H * dpr;
    cx.setTransform(dpr, 0, 0, dpr, 0, 0);
    renderer?.setSize(W, H, false);
    schedule();
  }
  function draw() {
    frame = false;
    if (mode === "table" || W < 2 || H < 2) return;
    const is3 = mode === "three",
      gpu = is3 && renderer && !renderer.getContext().isContextLost(),
      dense = graph.nodes.length > 14,
      scale = Math.min(W, H),
      focal = Math.max(W, H) * 1.38,
      rv = new T.Euler(is3 ? pitch : 0, is3 ? yaw : 0, 0, "YXZ");
    camera.fov = (2 * Math.atan(H / (2 * focal)) * 180) / Math.PI;
    camera.aspect = W / H;
    camera.position.z = focal;
    camera.updateProjectionMatrix();
    camera.updateMatrixWorld();
    $("gl").hidden = !gpu;
    cx.clearRect(0, 0, W, H);
    mx.clearRect(0, 0, 260, 150);
    for (let i = 0; i < Math.round((W * H) / 2100); i++) {
      cx.fillStyle = "rgba(164,201,255," + (0.11 + rand(i + 44) * 0.32) + ")";
      cx.fillRect(rand(i) * W, rand(i + 813) * H, rand(i + 987) + 0.5, 1.2);
    }
    const map = new Map(),
      neighbours = new Set([selected]);
    for (const l of graph.edges)
      if (l.a === selected || l.b === selected || l.id === activeEdge) {
        neighbours.add(l.a);
        neighbours.add(l.b);
      }
    positions = [];
    miniPoints = [];
    graph.nodes.forEach((n, i) => {
      const p = world.get(n.id),
        v = new T.Vector3(
          p[0] * (W - 32),
          -p[1] * (H - 55),
          is3 ? p[2] * scale : 0,
        ).applyEuler(rv);
      v.x = v.x * zoom + dx;
      v.y = v.y * zoom - dy + 10;
      const ratio = focal / (focal - v.z),
        x = W / 2 + v.x * ratio,
        y = H / 2 - v.y * ratio;
      const r0 =
        T.MathUtils.clamp(scale * 0.037, 13, 29) *
        (n.kind === "Trace" ? 1.22 : n.id === selected ? 1.1 : 1) *
        (dense ? Math.max(0.42, 3.1 / Math.sqrt(graph.nodes.length)) : 1) *
        Math.sqrt(zoom);
      const r = r0 * ratio,
        point = { ...n, x, y, r, i, z: v.z };
      positions.push(point);
      map.set(n.id, point);
      const o = objects.get(n.id);
      o.position.copy(v);
      o.scale.setScalar(r0);
      o.rotation.copy(rv);
      const col = color(n.kind),
        grad = cx.createRadialGradient(x, y, r * 0.55, x, y, r * 2.45);
      grad.addColorStop(0, col + (n.id === selected ? "6a" : "35"));
      grad.addColorStop(1, col + "00");
      cx.fillStyle = grad;
      cx.beginPath();
      cx.arc(x, y, r * 2.45, 0, 7);
      cx.fill();
      if (n.id === selected || matches.has(n.id)) {
        cx.beginPath();
        cx.strokeStyle = matches.has(n.id) ? "white" : col;
        cx.lineWidth = 1.3;
        cx.arc(x, y, r * 1.5 + 3, 0, Math.PI * 2);
        cx.stroke();
      }
      const a = 130 + p[0] * 246,
        b = 75 + p[1] * 141;
      miniPoints.push({ a, b, id: n.id });
      mx.fillStyle = col;
      mx.beginPath();
      mx.arc(a, b, n.id === selected ? 7 : 4, 0, 7);
      mx.fill();
    });
    const boxes = [],
      hits = (x, y, w, h) =>
        boxes.some(
          (b) =>
            Math.abs(b.x - x) < (b.w + w) * 0.5 &&
            Math.abs(b.y - y) < (b.h + h) * 0.5,
        );
    const ordered = [...positions].sort(
      (a, b) =>
        (b.id === selected) - (a.id === selected) ||
        Number(neighbours.has(b.id)) - Number(neighbours.has(a.id)) ||
        b.z - a.z,
    );
    for (const p of positions)
      boxes.push({ x: p.x, y: p.y, w: p.r * 2 + 8, h: p.r * 2 + 6 });
    for (const p of ordered) {
      const el = labelList[p.i],
        d = p.r * 2;
      Object.assign(el.style, {
        left: p.x + "px",
        top: p.y + "px",
        width: d + "px",
        height: d + "px",
        zIndex: String(Math.round(p.z) + 200),
      });
      el.style.setProperty("--ico", Math.max(11, p.r * 1.03) + "px");
      const cap = el.lastChild,
        txt = cap.textContent,
        w = Math.min(182, txt.length * (W < 520 ? 5.4 : 6.4) + 15);
      const offset = Math.max(
        w / 2 + 6 - p.x,
        Math.min(W - p.x - w / 2 - 6, 0),
      );
      const cy = p.y + p.r + 18,
        show =
          (!dense || zoom > 1.45 || p.i < 14 || neighbours.has(p.id)) &&
          !hits(p.x + offset, cy, w, 20);
      cap.style.marginLeft = offset * 2 + "px";
      cap.hidden = !(show || p.id === selected || matches.has(p.id));
      if (W < 480 && !dense && p.kind === "Metric") {
        cap.hidden = false;
        cap.textContent = p.label.split(" · ").pop();
      }
      if (!cap.hidden) boxes.push({ x: p.x + offset, y: cy, w, h: 23 });
    }
    graph.edges.forEach((l, i) => {
      const a = map.get(l.a),
        b = map.get(l.b);
      if (!a || !b) return;
      const angle = Math.atan2(b.y - a.y, b.x - a.x),
        u = Math.cos(angle),
        v = Math.sin(angle),
        d = Math.hypot(b.x - a.x, b.y - a.y);
      const x = a.x + u * (a.r + 6),
        y = a.y + v * (a.r + 6),
        X = b.x - u * (b.r + 8),
        Y = b.y - v * (b.r + 8),
        active = l.id === activeEdge || l.a === selected || l.b === selected;
      const c =
        l.mode === "derived" ? "#bb98ff" : active ? "#9ad7ff" : "#6986ab";
      cx.beginPath();
      cx.setLineDash(l.mode === "derived" ? [5, 5] : []);
      cx.strokeStyle = c + (active ? "ff" : dense ? "85" : "c4");
      cx.lineWidth = active ? 1.75 : 1.1;
      cx.moveTo(x, y);
      cx.lineTo(X, Y);
      cx.stroke();
      cx.setLineDash([]);
      cx.beginPath();
      cx.fillStyle = c;
      cx.moveTo(X, Y);
      cx.lineTo(X - 7 * u + 3 * v, Y - 7 * v - 3 * u);
      cx.lineTo(X - 7 * u - 3 * v, Y - 7 * v + 3 * u);
      cx.fill();
      const el = edgeLabels[i],
        w = l.rel.length * 6 + 9,
        mx = (x + X) / 2,
        my = (y + Y) / 2;
      el.hidden =
        d < 70 || (dense && !active) || hits(mx, my, w, 17) || W < 460;
      if (!el.hidden) {
        el.style.left = mx + "px";
        el.style.top = my + "px";
        boxes.push({ x: mx, y: my, w, h: 17 });
      }
    });
    if (gpu) renderer.render(scene, camera);
    else
      for (const { kind, x, y, r } of positions) {
        let c = color(kind);
        cx.strokeStyle = c;
        cx.lineWidth = 1.6;
        cx.beginPath();
        cx.arc(x, y, r, 0, Math.PI * 2);
        if (is3) {
          const g = cx.createRadialGradient(
            x - r * 0.32,
            y - r * 0.48,
            0,
            x,
            y,
            r,
          );
          g.addColorStop(0, c);
          g.addColorStop(1, "#15203b");
          cx.fillStyle = g;
        } else cx.fillStyle = "#142035";
        cx.fill();
        cx.stroke();
        if (is3) {
          cx.strokeStyle = c + "88";
          cx.beginPath();
          for (let k = 0; k < 15; k++) {
            const a = (2 * Math.PI * k * 3) / 14;
            cx.lineTo(x + r * 1.26 * Math.cos(a), y + r * 1.26 * Math.sin(a));
          }
          cx.stroke();
        }
      }
  }
  function reset() {
    dx = dy = yaw = pitch = 0;
    zoom = 1;
    schedule();
  }
  function scaleBy(f) {
    zoom = T.MathUtils.clamp(zoom * f, 0.42, 4.5);
    schedule();
  }
  function focus(id) {
    const p = world.get(id);
    if (!p) return;
    yaw = pitch = 0;
    zoom = 1.45;
    dx = -p[0] * (W - 32) * zoom;
    dy = -p[1] * (H - 55) * zoom - 10;
    schedule();
  }
  function fit() {
    yaw = pitch = 0;
    dx = dy = 0;
    zoom = 1;
    if (world.size) {
      const vs = [...world.values()],
        xs = vs.map((x) => x[0]),
        ys = vs.map((x) => x[1]);
      const xmin = Math.min(...xs),
        xmax = Math.max(...xs),
        ymin = Math.min(...ys),
        ymax = Math.max(...ys);
      zoom = Math.min(
        1.45,
        0.77 / Math.max(xmax - xmin, 0.1),
        0.73 / Math.max(ymax - ymin, 0.1),
      );
      dx = (-(xmin + xmax) / 2) * (W - 32) * zoom;
      dy = (-(ymin + ymax) / 2) * (H - 55) * zoom;
    }
    schedule();
  }
  space.onwheel = (e) => {
    e.preventDefault();
    scaleBy(Math.exp(-e.deltaY * 0.0014));
  };
  space.oncontextmenu = (e) => e.preventDefault();
  space.onpointerdown = (e) => {
    if (e.target.closest(".edge")) return;
    const id = e.target.closest(".node")?.dataset.id;
    drag = {
      x: e.clientX,
      y: e.clientY,
      id,
      pan: e.shiftKey || e.button === 2 || mode === "two",
      moved: false,
    };
    e.target.setPointerCapture(e.pointerId);
  };
  space.onpointermove = (e) => {
    if (!drag) return;
    const x = e.clientX - drag.x,
      y = e.clientY - drag.y;
    if (!drag.moved && Math.hypot(x, y) < 3) return;
    drag.moved = true;
    if (drag.id) {
      const p = world.get(drag.id);
      if (!p) return;
      const d = new T.Vector3(x / zoom, -y / zoom, 0).applyQuaternion(
        new T.Quaternion()
          .setFromEuler(new T.Euler(pitch, yaw, 0, "YXZ"))
          .invert(),
      );
      p[0] += d.x / (W - 32);
      p[1] -= d.y / (H - 55);
      p[2] += d.z / Math.min(W, H);
      saved.set(drag.id, p);
    } else if (drag.pan) {
      dx += x;
      dy += y;
    } else {
      yaw += x * 0.008;
      pitch = T.MathUtils.clamp(pitch + y * 0.008, -1.48, 1.48);
    }
    drag.x = e.clientX;
    drag.y = e.clientY;
    schedule();
  };
  space.onpointerup = () => {
    if (drag?.id && !drag.moved) pick(drag.id);
    drag = null;
  };
  space.onpointercancel = () => (drag = null);
  space.onkeydown = (e) => {
    if (e.target !== space) return;
    const actions = {
      ArrowRight: () => (yaw += 0.13),
      ArrowLeft: () => (yaw -= 0.13),
      ArrowDown: () => (pitch += 0.13),
      ArrowUp: () => (pitch -= 0.13),
      "+": () => scaleBy(1.2),
      "-": () => scaleBy(0.8),
      0: reset,
    };
    if (Object.hasOwn(actions, e.key)) {
      actions[e.key]();
      schedule();
      e.preventDefault();
    }
  };
  mini.onclick = (e) => {
    const x = (e.offsetX / mini.clientWidth) * 260,
      y = (e.offsetY / mini.clientHeight) * 150;
    const near = miniPoints.sort(
      (a, b) => Math.hypot(a.a - x, a.b - y) - Math.hypot(b.a - x, b.b - y),
    )[0];
    if (near) {
      pick(near.id);
      focus(near.id);
    }
  };
  $("zoomin").onclick = () => scaleBy(1.22);
  $("zoomout").onclick = () => scaleBy(0.82);
  $("fit").onclick = fit;
  $("reset").onclick = () => {
    saved.clear();
    layout();
    reset();
  };
  $("gl").onwebglcontextlost = (e) => {
    e.preventDefault();
    schedule();
  };
  $("gl").onwebglcontextrestored = schedule;
  new ResizeObserver(resize).observe(space);
  return { set, reset, focus, fit };
}
