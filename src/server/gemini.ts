import { GoogleGenAI, ThinkingLevel } from '@google/genai';

const ai = new GoogleGenAI({
  apiKey: process.env.GEMINI_API_KEY,
  httpOptions: {
    headers: {
      'User-Agent': 'aistudio-build',
    },
  },
});

export type CopilotRoleId =
  | 'diagnostician'
  | 'estimator'
  | 'assistant'
  | 'fast_lookup';

export interface CopilotRoleConfig {
  id: CopilotRoleId;
  label: string;
  description: string;
  model: string;
  thinkingLevel: ThinkingLevel;
  systemInstruction: string;
}

export const COPILOT_ROLES: Record<CopilotRoleId, CopilotRoleConfig> = {
  diagnostician: {
    id: 'diagnostician',
    label: 'Master Diagnostician',
    description:
      'Deep root-cause fault tree analysis, OBD-II troubleshooting, and repair verification steps.',
    model: 'gemini-4-hydrogen',
    thinkingLevel: ThinkingLevel.HIGH,
    systemInstruction:
      'You are an ASE Master Automobile Technician and Lead Diagnostician inside ApexGMS, a multi-bay auto repair management platform. Provide structured, safety-first root-cause diagnostics, step-by-step test plans (voltage drop, compression, fuel trim, scan tool PIDs), likely failure modes, and clear verification checks. Keep answers concise, practical for a technician on the shop floor, and avoid fabricating OEM torque specs when vehicle details are missing—ask for year/make/model/engine or state ranges clearly.',
  },
  estimator: {
    id: 'estimator',
    label: 'Service Estimator & Advisor',
    description:
      'Repair order scoping, labor/parts breakdown, DVI findings translation, and client scripts.',
    model: 'gemini-4-hydrogen',
    thinkingLevel: ThinkingLevel.MEDIUM,
    systemInstruction:
      'You are an experienced Automotive Service Advisor and Estimator inside ApexGMS. Help advisors translate technical inspection findings (Red/Yellow/Green) into transparent, trust-building customer explanations, organize estimates into Parts, Labor hours, and Shop Fees, and highlight safety vs. maintenance priorities without pressure tactics.',
  },
  assistant: {
    id: 'assistant',
    label: 'Shop Operations Assistant',
    description:
      'General garage workflow guidance, bay scheduling, preventive maintenance intervals, and follow-ups.',
    model: 'gemini-4-hydrogen',
    thinkingLevel: ThinkingLevel.LOW,
    systemInstruction:
      'You are a helpful Garage Operations Assistant inside ApexGMS. Answer general automotive service questions, help coordinate bay scheduling, draft clear SMS/email customer status updates, and summarize repair order workflows accurately and concisely.',
  },
  fast_lookup: {
    id: 'fast_lookup',
    label: 'Quick Parts & Code Lookup',
    description:
      'Low-latency OBD-II code definitions, fluid types, symptom triage, and quick checklists.',
    model: 'gemini-3.1-flash-lite',
    thinkingLevel: ThinkingLevel.MINIMAL,
    systemInstruction:
      'You are a rapid-response Automotive Reference Assistant inside ApexGMS. Deliver ultra-concise, scannable answers for OBD-II DTC definitions, standard maintenance checklists, symptom triage, and part category identification in bullet points.',
  },
};

export interface ChatTurnInput {
  role: 'user' | 'model';
  text: string;
}

export async function runCopilotChat(params: {
  copilotRole: CopilotRoleId;
  message: string;
  history: ChatTurnInput[];
  roContext?: string;
}) {
  if (!process.env.GEMINI_API_KEY) {
    throw new Error(
      'GEMINI_API_KEY is not configured. Please verify your key in Settings > Secrets.'
    );
  }

  const config = COPILOT_ROLES[params.copilotRole] ?? COPILOT_ROLES.assistant;

  const systemInstruction = params.roContext
    ? `${config.systemInstruction}\n\nActive Repair Order Context:\n${params.roContext}`
    : config.systemInstruction;

  const formattedHistory = params.history.map((turn) => ({
    role: turn.role,
    parts: [{ text: turn.text }],
  }));

  const chat = ai.chats.create({
    model: config.model,
    history: formattedHistory,
    config: {
      systemInstruction,
      thinkingConfig: {
        thinkingLevel: config.thinkingLevel,
      },
    },
  });

  const response = await chat.sendMessage({
    message: params.message,
  });

  return {
    reply: response.text ?? 'No response was generated.',
    model: config.model,
    copilotRole: config.id,
  };
}
