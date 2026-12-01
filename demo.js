const mission = {
  id: "context7-demo",
  objective: "Demonstrar a passagem de pesquisa a revisão humana",
  status: "RUNNING"
};

const stages = [
  ["pesquisa", "Nico Robin", "Reunir referências para a missão", "Referências reunidas para adaptação.",
    "context7-pesquisa-robin.json", { resultados: ["consulta de referência", "guia de integração"] }],
  ["adaptacao", "Hefestos", "Preparar adaptação para o preview", "Adaptação preparada para inspeção.",
    "context7-adaptacao-a4f91c2.json", { destino: "sandbox-lab / preview", candidato: "a4f91c2" }],
  ["revisao", "Heimdall", "Reunir evidências para a Watchtower", "Evidências ilustrativas reunidas.",
    "context7-consolidacao-watchtower.json", { parecer: "APTO_PARA_REVISAO_HUMANA", candidato: "a4f91c2" }]
];

export const events = [];
function append(type, message, taskId = null, attemptId = null, payload = null) {
  events.push({ seq: events.length + 1, missionId: mission.id, type, taskId, attemptId, message, payload });
}
append("MISSION_CREATED", "Missão ilustrativa Context7 iniciada.");

const artifacts = [];
const tasks = stages.map(([id, role, title, line, filename, evidence], index) => {
  const attemptId = "tentativa-" + id;
  const artifactId = "artefato-" + id;
  const attempt = { id: attemptId, number: 1, status: "SUCCEEDED", summary: line, logs: [{ line }] };
  artifacts.push({ id: artifactId, taskId: id, attemptId, filename, producer: role, content: { modo: "simulação", ...evidence } });
  if (index) append("TASK_UNLOCKED", "Estação de " + role + " liberada.", id);
  append("ATTEMPT_STARTED", role + " começou a trabalhar.", id, attemptId);
  append("ATTEMPT_LOG", line, id, attemptId, { line });
  append("ARTIFACT_CREATED", "Artefato ilustrativo disponível.", id, attemptId, { artifactId });
  append("ATTEMPT_FINISHED", line, id, attemptId, { status: attempt.status });
  return { id, role, title, dependsOn: index ? [stages[index - 1][0]] : [], attempts: [attempt] };
});

append("DECISION_REQUESTED", "O Anel Âmbar aguarda sua decisão.", "revisao", null, {
  status: "AWAITING_DECISION", revisionSeq: 1, candidateSha: "a4f91c2 · exemplo",
  consolidationSha256: "Valor ilustrativo", artifactId: artifacts.at(-1).id
});

export const snapshot = { mission, tasks, artifacts };
