const groups = [
  ["I", "Coordenação, Rotina & Estratégia", 19, 42, "Orquestrador|Shion|Shikamaru Nara|Erwin Smith|Monkey D. Luffy|Naruto Uzumaki"],
  ["II", "Negócios, Mercado & Domínios", 30, 55, "Nami|Gideon|Yato|Macofel|VP-Peças"],
  ["III", "Engenharia, Infraestrutura & Automação", 9, 79, "Dédalo|Hefestos|Bulma Briefs|Franky|Heimdall|Satoru Gojo"],
  ["IV", "Qualidade, Depuração & Segurança", 71, 55, "Kirito (Kazuto)|L Lawliet|Levi Ackerman|Ícaro|Itachi Uchiha|Veldora Tempest"],
  ["V", "Dados, Pesquisa & P&D", 82, 42, "Rimuru Tempest (Raphael)|Nico Robin|Souei|Senku Ishigami|Sophia"],
  ["VI", "Design & Multimídia", 92, 79, "Ramiris|Rebeca|Edward Elric"]
].map(([id, name, x, y, members]) => ({ id, name, x, y, members: members.split("|") }));

const roles = { "Rimuru Tempest": "Rimuru Tempest (Raphael)" };
const agentFor = (role) => roles[role] || role;
const groupFor = (role) => groups.find((group) => group.members.includes(agentFor(role)));
const labels = {
  PENDING: "Aguardando dependências", QUEUED: "Na fila", RUNNING: "Em execução",
  SUCCEEDED: "Concluída", FAILED: "Falhou", BLOCKED: "Bloqueada", CANCELLED: "Cancelada",
  AWAITING_DECISION: "Aguardando decisão", APPROVED: "Aprovada", REJECTED: "Rejeitada",
  SUPERSEDED: "Revisão substituída", INDISPONIVEL: "Indisponível",
  NAO_OBSERVADO: "Sem sinal observado", SEM_TELEMETRIA_REAL: "Sem telemetria",
  CONECTOR_CONFIGURADO: "Conector configurado", CONFIGURADO_NAO_VERIFICADO: "Configuração declarada",
  BLOQUEADO_O1_PENDENTE: "Gate O1 pendente"
};
const label = (status) => labels[status] || status;
const byId = (id) => document.getElementById(id);
const el = (tag, value, attrs = {}) => {
  const node = document.createElement(tag);
  if (value !== undefined) node.textContent = value;
  for (const [key, attr] of Object.entries(attrs)) node.setAttribute(key, attr);
  return node;
};
const button = (text, action, value) => el("button", text, { type: "button", ["data-" + action]: value });
const set = (id, value) => {
  const node = byId(id);
  if (node) node.textContent = value;
};
const definitionList = (entries) => {
  const list = el("dl");
  for (const [name, value] of entries) list.append(el("dt", name), el("dd", value));
  return list;
};
const classes = {
  RUNNING: "is-running", QUEUED: "is-queued", FAILED: "is-blocked",
  BLOCKED: "is-blocked", SUCCEEDED: "is-finished"
};
const priority = ["RUNNING", "QUEUED", "FAILED", "BLOCKED", "PENDING", "SUCCEEDED", "CANCELLED"];
const strongestStatus = (tasks) => priority.find((status) => tasks.some((task) => task.status === status));
const pagesDemo = document.documentElement.dataset.edition === "demo";

let missionId = "";
let snapshot;
let history = [];
let activeRoles = new Set();
let online = false;
let selection = 0;
let cursor = 0;
let refreshTimer;
let confirming;
let demoDecision;
let replayIndex = null;
let replayTimer;
let pulses = [];
let frame = 0;

async function api(path, body) {
  const response = await fetch("/api" + path, body === undefined ? { cache: "no-store" } : {
    method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body)
  });
  if (!response.ok) {
    const error = await response.json();
    throw new Error(error.error || error.reason || "Falha de comunicação com o Danger Room.");
  }
  return response.json();
}

function showConnection(connected) {
  online = connected;
  byId("connection").dataset.mode = connected ? "online" : "offline";
  set("connection", connected ? "Danger Room conectado" : "Conexão interrompida");
  byId("new-mission").disabled = !connected;
  if (!connected) set("worker-count", "—");
  renderGate();
}

function renderStatus(data) {
  activeRoles = new Set(data.workers.filter((worker) => worker.status === "ATIVO").map((worker) => worker.agentRole));
  set("worker-count", data.integrations.devLocalRunners.activeCount);
  const integrationNames = {
    bifrostBridge18652: "Ponte Bifröst · 18652", bifrostAstreon18654: "Ponte Astreon · 18654",
    astreonForge: "ASTREON Forge", kageBunshin: "KAGE BUNSHIN", openClawVps: "OpenClaw VPS", ciExterno: "CI externo"
  };
  byId("integrations")?.replaceChildren(...Object.entries(integrationNames).flatMap(([key, title]) => [
    el("dt", title), el("dd", label(data.integrations[key].state))
  ]));
  const options = data.missions.map((mission) => el("option", mission.gitRef + " · " + label(mission.status), { value: mission.id }));
  const select = byId("mission");
  select.replaceChildren(el("option", "Selecione uma missão", { value: "" }), ...options);
  select.value = missionId;
}

async function refresh() {
  const version = selection;
  const data = await api("/missions");
  if (version !== selection) return;
  if (!selection && !missionId) missionId = data.missions[0]?.id || "";
  renderStatus(data);
  if (!missionId) return;
  const id = missionId;
  const [current, log] = await Promise.all([api("/missions/" + id), api("/missions/" + id + "/events")]);
  if (id !== missionId || version !== selection || (snapshot && snapshot.currentSeq > current.currentSeq)) return;
  snapshot = current;
  if (!history.length || log.currentSeq >= history.at(-1).seq) history = log.events;
  render();
}

function queueRefresh() {
  if (refreshTimer) return;
  refreshTimer = setTimeout(() => {
    refreshTimer = undefined;
    refresh().catch(() => set("feedback", "O histórico ficará disponível após a reconexão."));
  }, 100);
}

function connect() {
  const stream = new EventSource("/api/stream?afterSeq=" + cursor);
  stream.onopen = () => {
    showConnection(true);
    set("feedback", "");
    queueRefresh();
  };
  stream.onerror = () => {
    showConnection(false);
    set("feedback", "Reconectando ao Danger Room. A simulação continua disponível pelo Portal.");
  };
  stream.onmessage = ({ data }) => {
    const event = JSON.parse(data);
    if (event.seq <= cursor) return;
    cursor = event.seq;
    if (event.missionId === missionId) {
      if (event.taskId && replayIndex === null) pulse(event);
      if (["TASK_RETRY_SCHEDULED", "MISSION_CANCELLED", "DECISION_RECORDED"].includes(event.type)) {
        invalidateReview("A revisão mudou. Feche o painel e abra a revisão atual.");
      }
    }
    queueRefresh();
  };
}

async function selectMission(id) {
  selection++;
  missionId = id;
  snapshot = undefined;
  history = [];
  replayIndex = null;
  stopReplay();
  pulses = [];
  render();
  await refresh();
}

function replayState() {
  const tasks = snapshot.tasks.map((task) => ({ ...task, status: task.dependsOn.length ? "PENDING" : "QUEUED" }));
  const byTask = new Map(tasks.map((task) => [task.id, task]));
  let missionStatus = "RUNNING";
  let gate;
  for (const event of history.slice(0, replayIndex + 1)) {
    const task = byTask.get(event.taskId);
    if (event.type === "ATTEMPT_STARTED" && task) task.status = "RUNNING";
    if (event.type === "ATTEMPT_FINISHED" && task) task.status = event.payload?.status || event.message.match(/-> (\w+)/)?.[1] || task.status;
    if (event.type === "ATTEMPT_HEARTBEAT_EXPIRED" && task) task.status = "FAILED";
    if (event.type === "TASK_UNLOCKED" && task) task.status = "QUEUED";
    if (event.type === "TASK_BLOCKED" && task) task.status = "BLOCKED";
    if (event.type === "TASK_RETRY_SCHEDULED") {
      for (const id of event.payload?.resetTaskIds || [event.taskId]) {
        if (byTask.has(id)) byTask.get(id).status = "PENDING";
      }
      missionStatus = "RUNNING";
      gate = undefined;
    }
    if (event.type === "DECISION_REQUESTED") {
      gate = event.payload;
      missionStatus = "AWAITING_DECISION";
    }
    if (["DECISION_RECORDED", "MISSION_CONSOLIDATED"].includes(event.type)) {
      missionStatus = event.payload.status;
      gate = undefined;
    }
    if (event.type === "MISSION_CANCELLED") {
      missionStatus = "CANCELLED";
      gate = undefined;
      for (const item of tasks.filter((item) => ["RUNNING", "QUEUED", "PENDING"].includes(item.status))) item.status = "CANCELLED";
    }
  }
  return { tasks, missionStatus, gate };
}

function displayed() {
  if (!snapshot) return { tasks: [], missionStatus: "", gate: undefined };
  if (replayIndex !== null) return replayState();
  return { tasks: snapshot.tasks, missionStatus: snapshot.mission.status, gate: snapshot.mission.decisionGate };
}

function renderAgents(tasks) {
  const query = byId("agent-search").value.trim().toLocaleLowerCase("pt-BR");
  const filter = byId("gallery-filter").value;
  const grid = byId("agents");
  const names = groups.filter((group) => !filter || filter === group.id).flatMap((group) => group.members);
  const nodes = names.filter((name) => name.toLocaleLowerCase("pt-BR").includes(query)).map((name) => {
    const taskStatus = strongestStatus(tasks.filter((task) => agentFor(task.role) === name));
    const row = button(name, "agent", name);
    row.className = "agent " + (classes[taskStatus] || "");
    row.append(el("span", groupFor(name).id + " · " + (taskStatus ? label(taskStatus) : "Sem tarefa nesta missão")));
    return row;
  });
  grid.replaceChildren(...(nodes.length ? nodes : [el("p", "Nenhum agente encontrado.", { class: "muted" })]));
}

function renderGraph(tasks) {
  const graph = byId("graph");
  if (!tasks.length) {
    graph.replaceChildren(el("p", "Inicie ou selecione uma missão para ver suas dependências.", { class: "muted" }));
    return;
  }
  graph.replaceChildren(...tasks.map((task) => {
    const node = button("", "task", task.id);
    node.className = classes[task.status] || "";
    const dependencies = task.dependsOn.map((id) => tasks.find((item) => item.id === id)?.role).filter(Boolean);
    node.append(el("small", task.role), el("strong", task.title), el("small", label(task.status)));
    if (dependencies.length) node.append(el("small", "Depende de " + dependencies.join(", ")));
    return node;
  }));
}

function renderGate(state = displayed()) {
  const { gate, missionStatus } = state;
  const panel = byId("gate");
  const awaiting = gate?.status === "AWAITING_DECISION";
  byId("amber-ring").hidden = !awaiting;
  panel.classList.toggle("gate-open", awaiting);
  panel.replaceChildren(el("h3", awaiting ? "Anel Âmbar · revisão " + gate.revisionSeq : "Decisão da missão"));
  if (awaiting) {
    panel.append(definitionList([["SHA do candidato", gate.candidateSha], ["SHA-256 da consolidação", gate.consolidationSha256]]));
    if (replayIndex === null && online) panel.append(button("Abrir revisão", "review", "true"));
    if (pagesDemo && !demoDecision) panel.append(button("Simular decisão na Watchtower", "review", "true"));
  } else {
    panel.append(el("p", missionStatus ? label(missionStatus) : "Selecione uma missão.", { class: "muted" }));
  }
  if (pagesDemo && demoDecision) panel.append(button("Reiniciar demonstração", "restart", "true"));
  if (confirming && (!online || !matchesReview(confirming, snapshot?.mission.decisionGate))) {
    invalidateReview(online ? "A revisão mudou. Feche o painel e abra a revisão atual." : "Conexão interrompida. Abra a revisão novamente após a reconexão.");
  }
}

function render() {
  const state = displayed();
  const { tasks, missionStatus } = state;
  const running = tasks.filter((task) => task.status === "RUNNING");
  const attention = tasks.filter((task) => ["BLOCKED", "FAILED"].includes(task.status));
  set("working", running.map((task) => task.role).join(" · ") || "Nenhuma tarefa em execução");
  set("work", running.map((task) => task.title).join(" · ") || snapshot?.mission.objective || "Aguardando seleção");
  set("intervention", missionStatus === "AWAITING_DECISION" ? "Revisão humana na Watchtower" :
    attention.map((task) => task.role + " · " + label(task.status)).join(" / ") || "—");
  for (const group of groups) {
    const state = strongestStatus(tasks.filter((task) => groupFor(task.role)?.id === group.id));
    document.querySelector('#stations [data-gallery="' + group.id + '"]').className = "station " + (classes[state] || "");
    document.querySelector('#branch-options [data-gallery="' + group.id + '"]').className = "branch-marker " + (classes[state] || "");
  }
  drawBranches(tasks);
  renderBeamLinks(state);
  renderAgents(tasks);
  renderGraph(tasks);
  renderGate(state);
  renderReplay();
}

function renderReplay() {
  const replaying = replayIndex !== null;
  const index = replayIndex ?? Math.max(0, history.length - 1);
  const event = history[index];
  const scrub = byId("replay-scrub");
  scrub.max = Math.max(0, history.length - 1);
  scrub.value = index;
  scrub.disabled = !history.length;
  byId("replay-live").setAttribute("aria-pressed", String(!replaying));
  byId("replay-play").disabled = !history.length;
  byId("replay-prev").disabled = !event || index === 0;
  byId("replay-next").disabled = !event || index === history.length - 1;
  set("replay-play", replayTimer ? "Pausar" : "Reproduzir");
  set("replay-position", event ? "#" + event.seq + " · " + (index + 1) + "/" + history.length : "—");
  set("replay-event", event ? event.message : "Selecione uma missão para acessar seu histórico.");
}

function stopReplay() {
  clearInterval(replayTimer);
  replayTimer = undefined;
}

function seek(index) {
  if (!history.length) return;
  replayIndex = Math.min(Math.max(0, index), history.length - 1);
  pulses = [];
  if (history[replayIndex]) pulse(history[replayIndex]);
  render();
}

function toggleReplay() {
  if (replayTimer) {
    stopReplay();
    renderReplay();
    return;
  }
  if (replayIndex === null || replayIndex >= history.length - 1) seek(0);
  replayTimer = setInterval(() => {
    if (replayIndex >= history.length - 1) {
      stopReplay();
      renderReplay();
      return;
    }
    seek(replayIndex + 1);
  }, 520);
  renderReplay();
}

const hall = document.querySelector(".hall-stage");
const canvas = byId("beams");
const beamLinks = byId("beam-links");
const ctx = canvas.getContext("2d");
const reduceMotion = matchMedia("(prefers-reduced-motion: reduce)");
const branchCanvas = byId("branches");
const branchContext = branchCanvas.getContext("2d");
const branchXY = (index) => [9 + index * 16.4, [36, 25, 16, 16, 25, 36][index]];

const center = { x: 50, y: 72 };
let beamSignature;

function beamEndpoints(task, tasks, fallbackRole) {
  const target = groupFor(task?.role || fallbackRole);
  if (!target) return null;
  const predecessor = task?.dependsOn.map((id) => groupFor(tasks.find((item) => item.id === id)?.role)).find(Boolean);
  const from = predecessor?.id === target.id ? { x: target.x + (target.x < 50 ? 12 : -12), y: target.y - 7 } : predecessor;
  return { from: from || center, target };
}

function renderBeamLinks({ tasks, gate }) {
  const available = tasks.filter((task) => task.status !== "PENDING" && task.status !== "CANCELLED");
  const showReview = gate?.status === "AWAITING_DECISION" && (!pagesDemo || !demoDecision);
  const signature = JSON.stringify([available.map((task) => task.id), showReview]);
  if (signature === beamSignature) return;
  beamSignature = signature;
  const svg = (name, attrs) => {
    const node = document.createElementNS("http://www.w3.org/2000/svg", name);
    for (const [key, value] of Object.entries(attrs)) node.setAttribute(key, value);
    return node;
  };
  const makeLink = ({ from, target }, title, taskId) => {
    const link = svg("a", { href: taskId ? "#hall" : "#watchtower", "aria-label": title });
    if (taskId) link.dataset.beamTask = taskId;
    else link.classList.add("beam-review");
    const d = `M ${from.x} ${from.y} Q ${(from.x + target.x) / 2} ${Math.min(from.y, target.y) - 22} ${target.x} ${target.y}`;
    link.append(svg("path", { d, class: "beam-line", "aria-hidden": "true" }),
      svg("path", { d, class: "beam-hit", "aria-hidden": "true" }));
    return link;
  };
  const links = available.flatMap((task) => {
    const endpoints = beamEndpoints(task, tasks);
    return endpoints ? [makeLink(endpoints, "Inspecionar tarefa de " + task.role + ": " + task.title, task.id)] : [];
  });
  if (showReview) {
    const last = available.at(-1);
    const from = groupFor(last?.role) || { x: 64, y: 56 };
    links.push(makeLink({ from, target: center }, "Abrir decisão na Watchtower"));
  }
  beamLinks.replaceChildren(...links);
}

function drawBranches(tasks) {
  const width = branchCanvas.clientWidth;
  const height = branchCanvas.clientHeight;
  const ratio = Math.min(devicePixelRatio, 2);
  branchCanvas.width = Math.round(width * ratio);
  branchCanvas.height = Math.round(height * ratio);
  branchContext.setTransform(ratio, 0, 0, ratio, 0, 0);
  const colors = { RUNNING: "#ffd38a", QUEUED: "#c7a371", SUCCEEDED: "#a4d0b0", FAILED: "#ffab92", BLOCKED: "#ffab92" };
  for (const [index, group] of groups.entries()) {
    const [x, y] = branchXY(index);
    const state = strongestStatus(tasks.filter((task) => groupFor(task.role)?.id === group.id));
    branchContext.strokeStyle = colors[state] || "#6d563c";
    branchContext.shadowColor = branchContext.strokeStyle;
    branchContext.shadowBlur = state === "RUNNING" ? 12 : 0;
    branchContext.lineWidth = state === "RUNNING" ? 2.5 : 1.5;
    branchContext.beginPath();
    branchContext.moveTo(width * .5, height * .94);
    branchContext.bezierCurveTo(width * .5, height * .49, width * x / 100, height * .65, width * x / 100, height * y / 100);
    branchContext.stroke();
  }
}

function pulse(event) {
  if (reduceMotion.matches || !["ATTEMPT_STARTED", "TASK_UNLOCKED", "ARTIFACT_CREATED", "TASK_BLOCKED"].includes(event.type)) return;
  const task = snapshot?.tasks.find((item) => item.id === event.taskId);
  const endpoints = beamEndpoints(task, snapshot?.tasks || [], event.payload?.role);
  if (!endpoints) return;
  pulses.push({ ...endpoints, color: event.type === "TASK_BLOCKED" ? "#ff9b83" : "#ffce87", start: performance.now() });
  if (!frame) frame = requestAnimationFrame(drawPulses);
}

function drawPulses(time) {
  frame = 0;
  const width = canvas.clientWidth;
  const height = canvas.clientHeight;
  const ratio = Math.min(devicePixelRatio, 2);
  if (canvas.width !== Math.round(width * ratio) || canvas.height !== Math.round(height * ratio)) {
    canvas.width = Math.round(width * ratio);
    canvas.height = Math.round(height * ratio);
  }
  ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
  ctx.clearRect(0, 0, width, height);
  pulses = pulses.filter((item) => time - item.start < 1150);
  for (const { from, target, start, color } of pulses) {
    const t = Math.max(0, (time - start) / 1150);
    const x0 = from.x * width / 100, y0 = from.y * height / 100;
    const x1 = target.x * width / 100, y1 = target.y * height / 100;
    const cx = (x0 + x1) / 2, cy = Math.min(y0, y1) - height * .22;
    ctx.globalAlpha = Math.min(1, (1 - t) * 1.8);
    ctx.shadowBlur = 18;
    ctx.shadowColor = color;
    ctx.strokeStyle = color;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(x0, y0);
    ctx.quadraticCurveTo(cx, cy, x1, y1);
    ctx.stroke();
    const x = (1 - t) ** 2 * x0 + 2 * (1 - t) * t * cx + t ** 2 * x1;
    const y = (1 - t) ** 2 * y0 + 2 * (1 - t) * t * cy + t ** 2 * y1;
    ctx.fillStyle = "#fff4d4";
    ctx.beginPath();
    ctx.arc(x, y, 4, 0, Math.PI * 2);
    ctx.fill();
  }
  if (pulses.length) frame = requestAnimationFrame(drawPulses);
}

function showDetail(...nodes) {
  byId("detail-content").replaceChildren(...nodes);
  if (!byId("detail").open) byId("detail").showModal();
}

function inspectAgent(name) {
  const group = groupFor(name);
  const tasks = displayed().tasks.filter((task) => agentFor(task.role) === name);
  const worker = { "Rimuru Tempest (Raphael)": "rimuru", Heimdall: "heimdall", Franky: "franky", "Ícaro": "icaro" }[name];
  const status = online && activeRoles.has(worker) ? "Executor local ativo" : "Sem sinal de executor local";
  const links = el("nav", undefined, { class: "actions" });
  const org = "https://github.com/Aldebaran-Forge";
  links.append(el("a", "Organização no GitHub ↗", { href: org, target: "_blank", rel: "noopener" }));
  showDetail(el("p", "Galeria " + group.id, { class: "eyebrow" }), el("h2", name), el("p", group.name + " · " + status),
    ...tasks.map((task) => button(task.title + " · " + label(task.status), "task", task.id)), links);
}

function inspectTask(id) {
  const task = displayed().tasks.find((item) => item.id === id);
  if (!task) return;
  const nodes = [el("p", task.role, { class: "eyebrow" }), el("h2", task.title), el("p", label(task.status))];
  if (replayIndex === null && task.blockReason) nodes.push(el("p", task.blockReason));
  const events = replayIndex === null ? null : history.slice(0, replayIndex + 1);
  for (const attempt of [...task.attempts].reverse()) {
    const started = events?.find((event) => event.type === "ATTEMPT_STARTED" && event.attemptId === attempt.id);
    if (events && !started) continue;
    const finished = !events || events.some((event) => ["ATTEMPT_FINISHED", "ATTEMPT_HEARTBEAT_EXPIRED"].includes(event.type) && event.attemptId === attempt.id);
    const row = el("div", undefined, { class: "attempt" });
    row.append(el("strong", "Tentativa " + attempt.number + " · " + label(finished ? attempt.status : "RUNNING")));
    if (finished && attempt.summary) row.append(el("p", attempt.summary));
    const logs = events ? events.filter((event) => event.type === "ATTEMPT_LOG" && event.attemptId === attempt.id).map((event) => event.payload?.line ?? event.message) :
      attempt.logs.map((line) => line.line);
    if (logs.length) row.append(el("pre", logs.join("\n")));
    const files = snapshot.artifacts.filter((artifact) => artifact.attemptId === attempt.id &&
      (!events || events.some((event) => event.payload?.artifactId === artifact.id)));
    for (const artifact of files) row.append(button(artifact.filename, "artifact", artifact.id));
    nodes.push(row);
  }
  const closed = ["SUCCEEDED", "REJECTED", "CANCELLED"].includes(snapshot.mission.status);
  if (online && replayIndex === null && !closed && ["SUCCEEDED", "FAILED", "BLOCKED"].includes(task.status)) {
    nodes.push(button("Ver impacto da reexecução", "impact", task.id));
  }
  showDetail(...nodes);
}

async function inspectArtifact(id) {
  const artifact = snapshot?.artifacts.find((item) => item.id === id);
  if (!artifact) return;
  if (pagesDemo) {
    showDetail(el("h2", artifact.filename), el("p", "Artefato ilustrativo · " + artifact.producer),
      el("pre", JSON.stringify(artifact.content, null, 2)), button("Voltar à tarefa", "task", artifact.taskId));
    return;
  }
  const response = await fetch("/api/artifacts/" + id);
  if (!response.ok) throw new Error("Artefato indisponível.");
  const bytes = await response.arrayBuffer();
  const digest = await crypto.subtle.digest("SHA-256", bytes);
  const hash = Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, "0")).join("");
  const verified = hash === artifact.sha256 && hash === response.headers.get("X-Artifact-SHA256");
  if (!verified) throw new Error("O SHA-256 do artefato diverge do registro da missão.");
  showDetail(el("h2", artifact.filename), definitionList([["SHA-256 verificado", hash], ["Produzido por", artifact.producer]]),
    el("pre", new TextDecoder().decode(bytes)), button("Voltar à tarefa", "task", artifact.taskId));
}

async function showImpact(id) {
  const impact = await api("/tasks/" + id + "/retry-impact");
  const list = el("ul");
  for (const task of impact.downstream) list.append(el("li", task.role + " · " + task.key));
  const nodes = [el("h2", "Reexecutar " + impact.task.role), el("p", "O histórico é preservado. Uma revisão aberta será substituída.")];
  if (impact.downstream.length) nodes.push(el("p", "Tarefas dependentes que voltam a aguardar execução"), list);
  nodes.push(button("Confirmar reexecução", "retry", id), button("Voltar à tarefa", "task", id));
  showDetail(...nodes);
}

function matchesReview(review, gate) {
  return missionId === review.missionId && gate?.status === "AWAITING_DECISION" && gate.revisionSeq === review.expectedRevisionSeq &&
    gate.candidateSha === review.expectedCandidateSha && gate.consolidationSha256 === review.expectedConsolidationSha256;
}

function invalidateReview(message) {
  if (!confirming) return;
  confirming.invalid = true;
  set("decision-message", message);
  for (const control of document.querySelectorAll("[data-decision]")) control.disabled = true;
}

function openReview() {
  if (pagesDemo) {
    const gate = displayed().gate;
    if (demoDecision || gate?.status !== "AWAITING_DECISION") return;
    stopReplay();
    renderReplay();
    const artifact = snapshot.artifacts.find((item) => item.id === gate.artifactId);
    const evidence = el("details");
    evidence.append(el("summary", artifact.filename), el("pre", JSON.stringify(artifact.content, null, 2)));
    set("decision-title", "Simulação · Watchtower");
    set("decision-message", "A decisão será registrada no replay desta demonstração.");
    byId("decision-evidence").replaceChildren(evidence);
    for (const control of document.querySelectorAll("[data-decision]")) {
      control.disabled = false;
      control.textContent = control.dataset.decision === "APPROVE" ? "Simular aprovação" : "Simular rejeição";
    }
    byId("decision-dialog").showModal();
    return;
  }
  const gate = snapshot?.mission.decisionGate;
  if (!online || replayIndex !== null || gate?.status !== "AWAITING_DECISION") return;
  confirming = { missionId, expectedCandidateSha: gate.candidateSha, expectedConsolidationSha256: gate.consolidationSha256, expectedRevisionSeq: gate.revisionSeq };
  const link = el("a", "Abrir consolidação ↗", { href: "/api/artifacts/" + gate.artifactId, target: "_blank", rel: "noopener" });
  byId("decision-evidence").replaceChildren(definitionList([["Revisão", gate.revisionSeq], ["SHA do candidato", gate.candidateSha],
    ["SHA-256 da consolidação", gate.consolidationSha256]]), link);
  set("decision-message", "");
  for (const control of document.querySelectorAll("[data-decision]")) control.disabled = false;
  byId("decision-dialog").showModal();
}

async function submitDecision(decision) {
  if (pagesDemo) {
    if (demoDecision || displayed().gate?.status !== "AWAITING_DECISION" || !byId("decision-dialog").open) return;
    const approved = decision === "APPROVE";
    demoDecision = {
      seq: history.at(-1).seq + 1, missionId, type: "DECISION_RECORDED",
      message: approved ? "Aprovação simulada registrada." : "Rejeição simulada registrada.",
      payload: { status: approved ? "SUCCEEDED" : "REJECTED" }
    };
    history = [...history, demoDecision];
    byId("decision-dialog").close();
    seek(history.length - 1);
    return;
  }
  if (!confirming || confirming.invalid || confirming.submitting || !online) return;
  const review = confirming;
  review.submitting = true;
  for (const control of document.querySelectorAll("[data-decision]")) control.disabled = true;
  try {
    const { missionId: id, expectedCandidateSha, expectedConsolidationSha256, expectedRevisionSeq } = review;
    await api("/missions/" + id + "/decision", { decision, expectedCandidateSha, expectedConsolidationSha256, expectedRevisionSeq });
    if (confirming === review) byId("decision-dialog").close();
    queueRefresh();
  } catch (error) {
    if (confirming !== review) return;
    if (error.message === "DECISION_DRIFT_DETECTED") {
      invalidateReview("A evidência mudou desde que você abriu o painel. Abra a revisão atual.");
      queueRefresh();
    } else {
      set("decision-message", error.message);
      review.submitting = false;
      for (const control of document.querySelectorAll("[data-decision]")) control.disabled = review.invalid || !online;
    }
  }
}

for (const [index, group] of groups.entries()) {
  const marker = button(group.id, "gallery", group.id);
  marker.style.setProperty("--x", group.x + "%");
  marker.style.setProperty("--y", group.y + "%");
  marker.setAttribute("aria-label", "Galeria " + group.id + " · " + group.name);
  byId("stations").append(marker);
  const branchMarker = marker.cloneNode(true);
  const [branchX, branchY] = branchXY(index);
  branchMarker.style.setProperty("--x", branchX + "%");
  branchMarker.style.setProperty("--y", branchY + "%");
  byId("branch-options").append(branchMarker);
  byId("gallery-filter").append(el("option", group.id + " · " + group.name, { value: group.id }));
}
new ResizeObserver(() => drawBranches(displayed().tasks)).observe(branchCanvas);

hall.addEventListener("pointermove", (event) => {
  if (event.pointerType === "touch" || reduceMotion.matches) return;
  const box = hall.getBoundingClientRect();
  hall.style.setProperty("--scene-x", 5 - ((event.clientX - box.left) / box.width) * 10 + "px");
  hall.style.setProperty("--scene-y", 2 - ((event.clientY - box.top) / box.height) * 4 + "px");
});
hall.addEventListener("pointerleave", () => {
  hall.style.removeProperty("--scene-x");
  hall.style.removeProperty("--scene-y");
});

byId("agent-search").addEventListener("input", () => renderAgents(displayed().tasks));
byId("gallery-filter").addEventListener("change", () => renderAgents(displayed().tasks));
byId("mission").addEventListener("change", (event) => selectMission(event.target.value).catch((error) => set("feedback", error.message)));
byId("new-mission").addEventListener("click", () => {
  if (pagesDemo) {
    byId("yggdrasil").scrollIntoView();
    if (!replayTimer) toggleReplay();
    return;
  }
  set("mission-error", "");
  byId("mission-dialog").showModal();
});
byId("decision-dialog").addEventListener("close", () => { confirming = undefined; });
byId("mission-form").addEventListener("submit", async (event) => {
  event.preventDefault();
  const form = event.currentTarget;
  const submit = form.querySelector('[type="submit"]');
  submit.disabled = true;
  try {
    const created = await api("/missions", Object.fromEntries(new FormData(form)));
    byId("mission-dialog").close();
    await selectMission(created.mission.id);
  } catch (error) {
    if (byId("mission-dialog").open) set("mission-error", error.message);
    else set("feedback", error.message);
  } finally {
    submit.disabled = false;
  }
});
byId("replay-live").addEventListener("click", () => {
  stopReplay();
  replayIndex = null;
  render();
});
byId("replay-play").addEventListener("click", toggleReplay);
byId("replay-prev").addEventListener("click", () => { stopReplay(); seek((replayIndex ?? history.length - 1) - 1); });
byId("replay-next").addEventListener("click", () => { stopReplay(); seek((replayIndex ?? 0) + 1); });
byId("replay-scrub").addEventListener("input", (event) => { stopReplay(); seek(Number(event.target.value)); });

beamLinks.addEventListener("keydown", (event) => {
  if (event.key !== " " || !event.target.matches("a")) return;
  event.preventDefault();
  event.target.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true }));
});
beamLinks.addEventListener("click", (event) => {
  const link = event.target.closest("a");
  if (!link) return;
  if (link.dataset.beamTask) {
    event.preventDefault();
    stopReplay();
    renderReplay();
    inspectTask(link.dataset.beamTask);
  } else if (pagesDemo) {
    event.preventDefault();
    openReview();
  }
});
byId("amber-ring").addEventListener("click", (event) => {
  if (!pagesDemo || demoDecision) return;
  event.preventDefault();
  openReview();
});

document.addEventListener("click", async (event) => {
  const control = event.target.closest("button");
  if (!control) return;
  const { gallery, agent, task, artifact, impact, retry, review, decision, restart } = control.dataset;
  try {
    if (gallery) {
      byId("gallery-filter").value = gallery;
      renderAgents(displayed().tasks);
      byId("gallery-filter").focus();
    }
    if (agent) inspectAgent(agent);
    if (task) inspectTask(task);
    if (artifact) await inspectArtifact(artifact);
    if (impact) await showImpact(impact);
    if (retry) {
      control.disabled = true;
      await api("/tasks/" + retry + "/retry", {});
      byId("detail").close();
      queueRefresh();
    }
    if (review) openReview();
    if (decision) await submitDecision(decision);
    if (restart && demoDecision) {
      stopReplay();
      history = history.filter((event) => event !== demoDecision);
      demoDecision = undefined;
      seek(0);
    }
  } catch (error) {
    control.disabled = false;
    if (byId("detail").open) byId("detail-content").append(el("p", error.message, { role: "status" }));
    else set("feedback", error.message);
  }
});

render();
if (pagesDemo) {
  const demo = await import("./demo.js");
  missionId = demo.snapshot.mission.id;
  snapshot = demo.snapshot;
  history = demo.events;
  byId("mission").replaceChildren(el("option", "Context7 · missão ilustrativa", { value: missionId }));
  byId("mission").disabled = true;
  byId("replay-live").hidden = true;
  set("connection", "Demonstração · Context7");
  seek(0);
} else {
  byId("new-mission").disabled = true;
  navigator.serviceWorker?.register("/offline.js").catch(() => {});
  try {
    // Capture the cursor first so that events during the initial snapshot are replayed.
    const health = await api("/health");
    cursor = health.currentSeq;
    await refresh();
  } catch {
    set("feedback", "Aguardando conexão com o Danger Room.");
  }
  connect();
}
