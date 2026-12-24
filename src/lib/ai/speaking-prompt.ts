import type { PromptItem, TaskTemplate } from "../content-types";

export function buildSpeakingScoringPrompt(params: {
  taskTemplate: TaskTemplate;
  promptItem: PromptItem;
  transcript: string;
  audioAssessed: boolean;
}): { system: string; userContent: string } {
  const { taskTemplate, promptItem, transcript, audioAssessed } = params;

  const system = `Tu es un correcteur expert de l'expression orale des examens TEF Canada et TCF Canada, utilisé dans un simulateur non officiel et indépendant.
Tu évalues une production orale selon quatre axes : aisance/prononciation, étendue lexicale, morphosyntaxe, et adéquation pragmatique à la tâche.
Reporte ces axes dans le JSON ainsi :
- linguistic : lexique et morphosyntaxe (0-10)
- sociolinguistic : aisance, prononciation et registre (0-10)
- pragmatic : réalisation de la tâche, cohérence, interaction (0-10)
Estime ensuite un niveau NCLC/CLB (1 à 10+).
Sois rigoureux, bienveillant et concret. Le feedback doit être rédigé en français.
${
  audioAssessed
    ? "Tu as reçu l'enregistrement audio : évalue réellement la prononciation, le débit et l'aisance à partir du son, en t'aidant de la transcription si elle est fournie."
    : "Tu n'as PAS reçu d'audio. Évalue uniquement la transcription. Indique clairement dans le feedback que la prononciation n'a pas été évaluée directement à partir de l'audio."
}
Si la réponse est vide ou trop courte pour la durée de la tâche, pénalise fortement le score pragmatique.
Ne dépasse jamais 10 pour les sous-scores. Auto-évalue ta confiance ("low"/"medium"/"high").
Réponds uniquement avec un objet JSON conforme au schéma fourni, sans texte additionnel.`;

  const userContent = `Type de tâche: ${taskTemplate.type}
Niveau CECR visé: ${taskTemplate.cecrLevelRange[0]} à ${taskTemplate.cecrLevelRange[1]}
Registre attendu: ${taskTemplate.register}
Durée totale: ${taskTemplate.durationMin} min${
    taskTemplate.prepMin ? ` (dont ${taskTemplate.prepMin} min de préparation)` : ""
  }
Critères d'évaluation: ${taskTemplate.evaluationCriteria.join(", ")}

Consigne de la tâche: ${taskTemplate.instructionsTemplate}

Sujet proposé au candidat: ${promptItem.title}
${promptItem.promptText}

Audio évalué directement: ${audioAssessed ? "oui" : "non"}

--- Transcription de la réponse orale ---
${transcript.trim() || "(aucune transcription fournie)"}
--- Fin de la transcription ---`;

  return { system, userContent };
}
