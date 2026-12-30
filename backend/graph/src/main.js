import {
  ChevronRight,
  Pause,
  Play,
  Activity,
  Search,
  Waypoints,
  Clock3,
  Box,
  Network,
  List,
  Maximize,
  Plus,
  Minus,
  Scan,
  RotateCcw,
  Route,
  X,
  PanelRight,
  Boxes,
  Globe,
  OctagonAlert,
  ScrollText,
  ChartNoAxesCombined,
  Database,
  CodeXml,
  Server,
  TriangleAlert,
  HeartPulse,
  Bot,
  ScanSearch,
  Circle,
  Crosshair,
  Focus,
  ArrowRight,
  ArrowLeft,
  GitBranch,
  Layers,
} from "lucide";
import { createView, color, symbol } from "./view.js";
const icons = {
  ChevronRight,
  Pause,
  Play,
  Activity,
  Search,
  Waypoints,
  Clock3,
  Box,
  Network,
  List,
  Maximize,
  Plus,
  Minus,
  Scan,
  RotateCcw,
  Route,
  X,
  PanelRight,
  Boxes,
  Globe,
  OctagonAlert,
  ScrollText,
  ChartNoAxesCombined,
  Database,
  CodeXml,
  Server,
  TriangleAlert,
  HeartPulse,
  Bot,
  ScanSearch,
  Circle,
  Crosshair,
  Focus,
  ArrowRight,
  ArrowLeft,
  GitBranch,
  Layers,
};
const $ = (id) => document.getElementById(id),
  esc = (x) =>
    String(x ?? "")
      .replaceAll("&", "&amp;")
      .replaceAll("<", "&lt;")
      .replaceAll(">", "&gt;")
      .replaceAll('"', "&quot;");
const svg = ([tag, attrs, children]) =>
  "<" +
  tag +
  " " +
  Object.entries(attrs)
    .map(([k, v]) => k + '="' + esc(v) + '"')
    .join(" ") +
  ">" +
  (children || []).map(svg).join("") +
  "</" +
  tag +
  ">";
const icon = (k) => "<i>" + svg(icons[k] || Circle) + "</i>";
document
  .querySelectorAll("[data-i]")
  .forEach((el) => (el.innerHTML = svg(icons[el.dataset.i])));
const fmt = (t) =>
  new Date(t).toLocaleString("en-GB", {
    day: "2-digit",
    month: "short",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hour12: false,
    timeZone: "Asia/Kolkata",
  }) + " IST";
const pretty = (s) =>
  s.replaceAll("_", " ").replace(/^./, (c) => c.toUpperCase());
const offline = window.__DDOPS_CAPTURE__,
  byId = new Map(),
  hidden = new Set();
let data = { nodes: [], edges: [] },
  active = "",
  link = "",
  trace = "",
  view = "three",
  paused = false,
  last = null,
  shown = { nodes: [], edges: [] },
  scoped = [],
  focused = false,
  allWindow = [],
  limit = 70,
  manual = false;
const graph = createView({ icon, pick, edgePick });
const narrow = matchMedia("(max-width:960px)");
$("inspect").hidden = true;
narrow.addEventListener('change',e=>{if(e.matches)$("inspect").hidden=true})
if(location.pathname==='/ops/graph/'){
 document.body.classList.add('embedded')
 document.querySelector('header h1').textContent='Operational evidence'
}
function status(text, col) {
  $("status").textContent = text;
  $("status").style.setProperty("--status", col);
}
function warn(text = "") {
  $("warning").hidden = !text;
  $("warning").textContent = text;
}
function showInspector() {
  $("inspect").hidden = false;
}
function pick(id) {
  active = id;
  link = "";
  manual = true;
  showInspector();
  render();
}
function edgePick(id) {
  link = id;
  manual = true;
  showInspector();
  render();
}
function related(n, desc, arrow = "ChevronRight") {
  if (!n) return "";
  return (
    '<button class="related" data-node="' +
    n.id +
    '"><b style="color:' +
    color(n.kind) +
    '">' +
    icon(symbol(n.kind)) +
    "</b><span><small>" +
    esc(desc) +
    "</small>" +
    esc(pretty(n.label)) +
    "</span>" +
    icon(arrow) +
    "</button>"
  );
}
function facts(pairs) {
  return (
    "<dl>" +
    pairs
      .filter(([, v]) => v !== null && v !== undefined && v !== "")
      .map(
        ([k, v]) =>
          "<div><dt>" +
          esc(pretty(k)) +
          '</dt><dd class="' +
          (String(v).length >= 20 ? "mono" : "") +
          '">' +
          esc(v) +
          "</dd></div>",
      )
      .join("") +
    "</dl>"
  );
}
const explanations = {
  Agent: "A recorded analysis step. Follow its findings to the evidence.",
  Finding:
    "Detector assessment tied to specific evidence. It does not establish the root cause.",
  Metric:
    "Latest recorded measurement for this series. A service counter can cover many requests.",
  Error:
    "Observed failure signal. Check related spans and logs before assigning a cause.",
  Trace: "Operations grouped by an exact trace ID.",
  Service: "Source of the recorded telemetry.",
  API: "Operation group recorded by the observer. A group can cover multiple routes.",
  Span: "A timed operation from this trace.",
  Log: "A sanitized event from the source.",
  Code: "Recorded source reference. Inspect the exception before blaming a revision.",
  Database: "Database dependency observed by the source.",
  Server: "Server identity supplied by instrumentation.",
  Issue: "Upstream detector finding, subject to review.",
};
function inspect() {
  const el = $("details"),
    l = shown.edges.find((x) => x.id === link),
    n = byId.get(active);
  if (l) {
    el.innerHTML =
      "<h2>" +
      esc(pretty(l.rel)) +
      "</h2><p>" +
      esc(l.why) +
      "</p>" +
      related(byId.get(l.a), "FROM") +
      related(byId.get(l.b), "TO") +
      facts([
        ["meaning", l.mode],
        ["observed", fmt(l.at)],
        ["record ID", l.ref],
        ["cited evidence",l.citation],
      ]);
    return;
  }
  if (!n || !shown.nodes.includes(n)) {
    el.innerHTML =
      "<p>Select a node or relationship to inspect its evidence.</p>";
    return;
  }
  const links = shown.edges.filter((l) => l.a === active || l.b === active);
  const reason =
    n.kind === "Agent" && n.fields.mode === "rules"
      ? "LangGraph rules flagged a recorded signal. No model inference is implied."
      : explanations[n.kind] || "Source observation.";
  const relationships = links
    .map((e) =>
      related(
        byId.get(e.a === active ? e.b : e.a),
        e.rel,
        e.a === active ? "ArrowRight" : "ArrowLeft",
      ),
    )
    .join("");
  el.innerHTML =
    '<div class="heading" style="color:' +
    color(n.kind) +
    '">' +
    icon(symbol(n.kind)) +
    esc(n.kind) +
    " · " +
    esc(pretty(n.state)) +
    "</div><h2>" +
    esc(pretty(n.label)) +
    "</h2><p>" +
    esc(reason) +
    "</p>" +
    '<button class="action" id="focus">' +
    icon("Crosshair") +
    'Focus</button><button class="action" id="isolate">' +
    icon("Focus") +
    (focused ? "Restore" : "Isolate") +
    "</button>" +
    "<h3>Linked signals · " +
    links.length +
    "</h3>" +
    relationships +
    facts([
      ["source", n.source],
      ["last seen", fmt(n.at)],
      ...Object.entries(n.fields),
      ["records", n.count],
      ["latest ref", n.ref],
    ]) +
    (links.length
      ? "<h3>Why linked?</h3>" +
        links
          .map(
            (l) =>
              '<button class="related" data-edge="' +
              l.id +
              '"><span>' +
              esc(l.rel.replaceAll("_", " ")) +
              "</span>" +
              icon("ChevronRight") +
              "</button>",
          )
          .join("")
      : "");
  $("focus").onclick = () => {
    setView("three");
    graph.focus(n.id);
  };
  $("isolate").onclick = () => {
    focused = !focused;
    render();
    graph.fit();
  };
}
function adjacent(ids, rels, hops = 1) {
  const found = new Set(ids);
  for (let i = 0; i < hops; i++) {
    const now = new Set(found);
    for (const e of rels)
      if (now.has(e.a) || now.has(e.b)) {
        found.add(e.a);
        found.add(e.b);
      }
  }
  return found;
}
function around(id, edges) {
  const ids = adjacent([id], edges),
    next = new Set(ids);
  for (const e of edges) {
    if (ids.has(e.b) && ["EXPOSES", "CITES", "FLAGGED"].includes(e.rel))
      next.add(e.a);
    if (
      ids.has(e.a) &&
      ["RETURNED", "REPORTED", "RAISED", "PARENT_OF", "QUERIED"].includes(e.rel)
    )
      next.add(e.b);
  }
  const extra = new Set(next);
  for (const e of edges) {
    if (
      next.has(e.a) &&
      ["MEASURED", "RUNS_ON"].includes(e.rel) &&
      byId.get(e.a)?.kind === "Service"
    )
      extra.add(e.b);
    if (next.has(e.b) && e.rel === "FLAGGED") extra.add(e.a);
  }
  const series = new Set();
  return allWindow.filter((n) => {
    if (!extra.has(n.id)) return false;
    if (n.kind === "Metric" && !n.fields.trace_id) {
      const key = n.source + n.label;
      if (series.has(key)) return false;
      series.add(key);
    }
    return true;
  });
}
function update(payload) {
  last = payload;
  if (paused) return;
  const before = data;
  data = payload;
  if (offline) status("Snapshot · " + fmt(data.readAt), "#bba5ff");
  else if (data.status === "connected")
    status("Connected · " + fmt(data.readAt).split(", ").pop(), "#4de1b8");
  else
    status(
      data.status === "connecting" ? "Connecting" : "Stale view",
      "#ffbb62",
    );
  const messages = [];
  if (data.reason)
    messages.push(data.reason + (data.nodes.length ? ". Showing the last snapshot." : ""));
  if (data.skipped)
    messages.push(data.skipped + " incompatible records skipped.");
  $("counts").title = data.limited ? "Most recent 150 observations" : "";
  if (data.nodes.length && data.readAt - data.nodes[0].at > 900000)
    messages.push("No new evidence in 15 minutes.");
  warn(messages.join(" "));
  if (
    before.tag === data.tag &&
    before.status === data.status &&
    before.revision &&
    Math.floor(before.readAt / 60000) === Math.floor(data.readAt / 60000)
  )
    return;
  byId.clear();
  data.nodes.forEach((n) => byId.set(n.id, n));
  if (!manual && before.revision !== data.revision) {
    trace = "";
    active = "";
    link = "";
    if (
      data.nodes.some((n) => ["Error", "Issue", "Finding"].includes(n.kind)) &&
      !data.nodes.some((n) => n.kind === "Trace")
    )
      $("scope").value = "fail";
  }
  render();
}
const isError = (n) => ["failed", "flagged", "candidate"].includes(n.state);
function render() {
  const cutoff =
    (data.readAt || Date.now()) - Number($("time").value) * 3600000;
  allWindow = data.nodes.filter((n) => n.at >= cutoff);
  const ids = new Set(allWindow.map((n) => n.id));
  const edges = data.edges.filter(
    (e) => ids.has(e.a) && ids.has(e.b) && e.at >= cutoff,
  );
  const traces = allWindow.filter((n) => n.kind === "Trace");
  const linked = new Set(
    edges.filter((e) => e.rel === "CITES").map((e) => e.b),
  );
  const rank = (n) =>
    edges.some((e) => e.a === n.id && linked.has(e.b))
      ? 2
      : edges.some((e) => e.a === n.id && byId.get(e.b)?.state === "failed")
        ? 1
        : 0;
  traces.sort((a, b) => rank(b) - rank(a) || b.at - a.at);
  if (!traces.some((n) => n.id === trace)) trace = traces[0]?.id || "";
  let value = $("scope").value;
  $("trace").innerHTML = traces
    .map((n) => {
      const children = edges.filter((e) => e.a === n.id && e.rel === "CONTAINS")
      const s = children.find(e=>!byId.get(e.b)?.fields.parent) || children[0];
      return (
        '<option value="' +
        n.id +
        '">' +
        esc(
          (s ? byId.get(s.b).label : "Trace") +
            "  /  " +
            n.fields.trace_id.slice(0, 8),
        ) +
        "</option>"
      );
    })
    .join("");
  $("trace").value = trace;
  $("tracebar").hidden =
    view === "table" || !traces.length || value !== "focus";
  if (value === "focus" && trace && !manual) {
    const newest = allWindow.find((n) =>
      ["Error", "Finding", "Issue"].includes(n.kind),
    );
    if (newest && !around(trace, edges).some((n) => n.id === newest.id) && !linked.size) {
      value = "fail";
      $("scope").value = value;
    }
  }
  if (value === "focus" && trace) scoped = around(trace, edges);
  else if (value === "fail" || value === "agents") {
    const neighbors = adjacent(
      allWindow
        .filter((n) => (value === "fail" ? isError(n) : n.kind === "Agent"))
        .map((n) => n.id),
      edges,
      value === "fail" ? 2 : 3,
    );
    scoped = allWindow.filter((n) => neighbors.has(n.id));
  } else scoped = allWindow;
  const flagged = allWindow.filter((n) =>
    ["Error", "Issue", "Finding"].includes(n.kind),
  );
  $("jump").hidden = !flagged.length;
  $("jump").innerHTML = icon("ScanSearch") + flagged.length + " flagged";
  const q = $("query").value.toLowerCase().trim();
  const matches = new Set(
    q
      ? allWindow
          .filter((n) =>
            [n.label, n.kind, n.ref, n.source, ...Object.values(n.fields)]
              .join(" ")
              .toLowerCase()
              .includes(q),
          )
          .map((n) => n.id)
      : [],
  );
  if (q) {
    const nearby = adjacent(matches, edges);
    scoped = allWindow.filter((n) => nearby.has(n.id));
  }
  const counts = {};
  for (const n of scoped) counts[n.kind] = (counts[n.kind] || 0) + 1;
  $("types").innerHTML = Object.keys(counts)
    .sort((a, b) => a.localeCompare(b))
    .map(
      (k) =>
        '<button aria-pressed="' +
        !hidden.has(k) +
        '" data-type="' +
        k +
        '"><i style="color:' +
        color(k) +
        '">' +
        svg(icons[symbol(k)]) +
        "</i>" +
        k +
        "<b>" +
        counts[k] +
        "</b></button>",
    )
    .join("");
  let nodes = scoped.filter((n) => !hidden.has(n.kind));
  if (focused) {
    const keep = adjacent([active], edges);
    nodes = nodes.filter((n) => keep.has(n.id));
  }
  if (!nodes.some((n) => n.id === active))
    active =
      (
        nodes.find((n) => matches.has(n.id)) ||
        nodes.find((n) => n.kind === "Finding") ||
        nodes.find(isError) ||
        nodes.find((n) => n.kind === "Trace") ||
        nodes[0]
      )?.id || "";
  const total = nodes.length;
  if (view !== "table" && nodes.length > limit)
    nodes = [...nodes]
      .sort(
        (a, b) =>
          Number(b.id === active) - Number(a.id === active) ||
          Number(matches.has(b.id)) - Number(matches.has(a.id)),
      )
      .slice(0, limit);
  const included = new Set(nodes.map((n) => n.id));
  shown = {
    nodes,
    edges: edges.filter((e) => included.has(e.a) && included.has(e.b)),
  };
  $("counts").textContent =
    nodes.length +
    (total > nodes.length ? " of " + total : "") +
    " nodes · " +
    shown.edges.length +
    " links";
  $("source").innerHTML =
    icon("Database") + " " + esc(data.engine || "Neo4j");
  $("empty").hidden = !!nodes.length || view === "table";
  $("empty").textContent =
    data.status === "connecting"
      ? "Reading evidence…"
      : data.nodes.length
        ? "No matching signals. Try a different view or time range."
        : "No telemetry available from the connected sources.";
  $("grid").hidden = view !== "table";
  for (const k of ["toolbar", "space", "mini"]) $(k).hidden = view === "table";
  if (view === "table")
    $("grid").innerHTML =
      "<table><thead><tr><th>Entity</th><th>Type</th><th>State</th><th>Last observed</th></tr></thead><tbody>" +
      nodes
        .map(
          (n) =>
            '<tr><td><button data-node="' +
            n.id +
            '" style="color:' +
            color(n.kind) +
            '">' +
            icon(symbol(n.kind)) +
            esc(n.label) +
            "</button></td><td>" +
            n.kind +
            "</td><td>" +
            n.state +
            "</td><td>" +
            fmt(n.at) +
            "</td></tr>",
        )
        .join("") +
      "</tbody></table><h3>Relationships</h3><table>" +
      shown.edges
        .map(
          (e) =>
            "<tr><td>" +
            esc(byId.get(e.a).label) +
            '</td><td><button data-edge="' +
            e.id +
            '">' +
            esc(e.rel) +
            "</button></td><td>" +
            esc(byId.get(e.b).label) +
            "</td></tr>",
        )
        .join("") +
      "</table>";
  graph.set(shown, active, link, view, matches);
  inspect();
}
const reset = () => {
  focused = false;
  manual = true;
  hidden.clear();
  active = link = "";
  graph.reset();
  render();
};
function setView(k) {
  view = k;
  for (const v of ["two", "three", "table"])
    $(v).setAttribute("aria-pressed", k === v);
  render();
}
for (const k of ["two", "three", "table"]) $(k).onclick = () => setView(k);
$("scope").onchange = () => {
  $("query").value = "";
  reset();
};
$("time").onchange = reset;
$("trace").onchange = (e) => {
  trace = e.target.value;
  $("query").value = "";
  reset();
};
$("query").oninput = reset;
$("query").onkeydown = (e) => {
  if (e.key === "Enter" && shown.nodes.length) {
    pick(
      shown.nodes.find((x) =>
        x.label.toLowerCase().includes(e.target.value.toLowerCase()),
      )?.id || active,
    );
    graph.focus(active);
  }
};
$("jump").onclick = () => {
  $("query").value = "";
  $("scope").value = "fail";
  reset();
};
$("resetTypes").onclick = () => {
  hidden.clear();
  render();
};
$("types").onclick = (e) => {
  const t = e.target.closest("[data-type]")?.dataset.type;
  if (!t) return;
  hidden.has(t) ? hidden.delete(t) : hidden.add(t);
  render();
};
document.addEventListener("click", (e) => {
  const b = e.target.closest("[data-node],[data-edge]");
  if (!b) return;
  if (b.dataset.node) pick(b.dataset.node);
  else edgePick(b.dataset.edge);
  $("inspect").scrollTop = 0;
});
$("close").onclick = () => ($("inspect").hidden = true);
$("inspectBtn").onclick = () => ($("inspect").hidden = !$("inspect").hidden);
$("full").onclick = async () => {
  try {
    if (document.fullscreenElement) await document.exitFullscreen();
    else await document.documentElement.requestFullscreen();
  } catch {
    warn("Full screen is unavailable in this browser.");
  }
};
document.onkeydown = (e) => {
  if (e.key === "/" && e.target.tagName !== "INPUT") {
    e.preventDefault();
    $("query").focus();
  }
  if (e.key === "Escape") {
    $("query").value = "";
    reset();
    if (narrow.matches) $("inspect").hidden = true;
  }
};
if (location.pathname==='/personal-graph/') {
  $("probe").hidden=true
  $("scope").value="all"
  async function personalGraph(){
    try{
      const reports=await new Promise((resolve,reject)=>{
        const timer=setTimeout(()=>{window.removeEventListener('message',receive);reject(Error())},8000)
        function receive(e){
          if(e.origin!==location.origin||e.source!==parent||e.data?.type!=='private-history')return
          clearTimeout(timer)
          window.removeEventListener('message',receive)
          resolve(e.data.reports)
        }
        window.addEventListener('message',receive)
        parent.postMessage('private-graph-ready',location.origin)
      })
      const nodes=[],edges=[]
      for(const r of reports.slice(0,12)){
        const at=Number(r.created)
        nodes.push({id:r.id,at,ref:r.id,kind:'Finding',source:'Personal reports',label:r.model,state:'observed',fields:{tokens:r.tokens??'Unknown',created:fmt(at)}})
        JSON.parse(r.evidence).slice(-12).forEach((event,i)=>{
          const id=r.id+'-'+i
          nodes.push({id,at:Number(event.at),ref:id,kind:event.trace?'Trace':event.action==='groq'?'API':event.action.endsWith('_matches')?'Metric':'Log',label:event.action,source:'Investigation',state:'observed',fields:{trace_id:event.trace||'',result:event.result,duration:event.ms??'Unknown'}})
          edges.push({id:'link-'+id,a:r.id,b:id,rel:'CITES',at})
        })
      }
      update({nodes,edges,engine:'Personal reports · PostgreSQL',readAt:Date.now(),status:'connected',revision:reports[0]?.id,tag:reports[0]?.id})
      if(!nodes.length)warn('No personal investigations yet.')
    }catch{status('Unavailable','#ffbb62');warn('Could not load private evidence. Reload to retry.')}
  }
  personalGraph()
} else if (offline) {
  update(offline);
} else {
  const embedded = location.pathname !== "/";
  const tok = embedded
    ? ""
    : location.hash.slice(1) || sessionStorage.getItem("ddops-view") || "";
  if (!embedded && location.hash) {
    history.replaceState(null, "", location.pathname);
    sessionStorage.setItem("ddops-view", tok);
  }
  const headers = embedded ? {} : { Authorization: "Bearer " + tok };
  $("freeze").hidden = false;
  $("probe").hidden = embedded;
  $("freeze").onclick = () => {
    paused = !paused;
    $("freeze").innerHTML = icon(paused ? "Play" : "Pause");
    $("freeze").ariaLabel = $("freeze").title = paused
      ? "Resume live updates"
      : "Pause live updates";
    if (paused) status("Paused", "#ffc35e");
    else if (last) update(last);
  };
  $("probe").onclick = async () => {
    $("probe").disabled = true;
    try {
      const r = await fetch("api/check", { method: "POST", headers });
      if (!r.ok) throw Error();
      $("query").value = "";
      $("scope").value = "focus";
      manual = true;
      trace = (await r.json()).trace_id;
      active = "";
      link = "";
      focused = false;
      hidden.clear();
      graph.reset();
      const existing = data.nodes.find(
        (n) => n.kind === "Trace" && n.fields.trace_id === trace,
      );
      if (existing) {
        trace = existing.id;
        render();
      }
    } catch {
      warn("Database check failed. Verify the connection.");
    } finally {
      $("probe").disabled = false;
    }
  };
  async function listen() {
    let delay = 800;
    while (true) {
      try {
        const resp = await fetch("api/stream", { headers, cache: "no-store" });
        if (resp.status === 401 || resp.status === 403) {
          status("Sign-in required", "#f19789");
          if(embedded){document.body.replaceChildren();location.replace(location.pathname);return;}
          warn("Open the private viewer URL from the backend terminal.");
          return;
        }
        if (!resp.ok) throw Error();
        const reader = resp.body
          .pipeThrough(new TextDecoderStream())
          .getReader();
        let text = "";
        while (true) {
          const r = await reader.read();
          if (r.done) {
            if (embedded) throw Error("stream closed");
            throw Error();
          }
          text += r.value;
          const blocks = text.split("\n\n");
          text = blocks.pop();
          for (const block of blocks) {
            const line = block.split("\n").find((s) => s.startsWith("data: "));
            if (line) {
              const msg = JSON.parse(line.slice(6));
              const tr = msg.nodes.find(
                (n) => n.kind === "Trace" && n.fields.trace_id === trace,
              );
              if (tr) trace = tr.id;
              update(msg);
              delay = 800;
            }
          }
        }
      } catch {
        status("Reconnecting", "#f3b467");
        warn("Live stream interrupted. Last graph retained.");
        await new Promise((r) => setTimeout(r, delay));
        delay = Math.min(delay * 2, 10000);
      }
    }
  }
  listen();
}

function setPalette(mode) {
  document.documentElement.dataset.mode=mode;
  $("mode").textContent=mode==="light"?"☾  Dark":"☀  Light";
}
try { setPalette(localStorage.getItem("ddops-surface")==="dark"?"dark":"light") }
catch { setPalette("light") }
$("mode").onclick=()=>{
  const mode=document.documentElement.dataset.mode==="light"?"dark":"light"
  setPalette(mode)
  try { localStorage.setItem("ddops-surface",mode) } catch {}
}
