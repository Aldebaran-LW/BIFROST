const mission = {
  id: "context7-demo",
  objective: "Demonstrar a passagem de pesquisa a revisão humana",
  status: "RUNNING"
};

const tasks = [
  { id: "pesquisa", role: "Nico Robin", title: "Reunir referências para a missão", dependsOn: [] },
  { id: "adaptacao", role: "Hefestos", title: "Preparar adaptação para o preview", dependsOn: ["pesquisa"] },
  { id: "revisao", role: "Heimdall", title: "Reunir evidências para a Watchtower", dependsOn: ["adaptacao"] }
].map((task) => ({ ...task, attempts: [] }));

export const snapshot = { mission, tasks, artifacts: [] };

const records = [
  ["MISSION_CREATED", null, "Missão ilustrativa Context7 iniciada."],
  ["ATTEMPT_STARTED", "pesquisa", "Nico Robin começou a pesquisa."],
  ["ATTEMPT_LOG", "pesquisa", "Referências reunidas para adaptação."],
  ["ATTEMPT_FINISHED", "pesquisa", "Pesquisa concluída.", { status: "SUCCEEDED" }],
  ["TASK_UNLOCKED", "adaptacao", "A estação de Hefestos foi liberada."],
  ["ATTEMPT_STARTED", "adaptacao", "Hefestos começou a preparar o preview."],
  ["ATTEMPT_LOG", "adaptacao", "Adaptação preparada para inspeção."],
  ["ATTEMPT_FINISHED", "adaptacao", "Adaptação concluída.", { status: "SUCCEEDED" }],
  ["TASK_UNLOCKED", "revisao", "A estação de Heimdall foi liberada."],
  ["ATTEMPT_STARTED", "revisao", "Heimdall começou a revisar o candidato."],
  ["ATTEMPT_FINISHED", "revisao", "Evidências ilustrativas reunidas.", { status: "SUCCEEDED" }],
  ["DECISION_REQUESTED", "revisao", "O Anel Âmbar aguarda sua decisão.", {
    status: "AWAITING_DECISION", revisionSeq: 1, candidateSha: "a4f91c2 · exemplo",
    consolidationSha256: "Valor ilustrativo"
  }]
];

export const events = records.map(([type, taskId, message, payload], index) => ({
  seq: index + 1, missionId: mission.id, type, taskId, message, payload
}));
