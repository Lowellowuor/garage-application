import React, { useEffect, useRef, useState } from 'react';
import {
  Bot,
  Eraser,
  Send,
  User as UserIcon,
  Wrench,
  AlertCircle,
} from 'lucide-react';
import { apiFetch } from '../lib/api.ts';
import type {
  ChatMessage,
  CopilotRoleId,
  CopilotRoleInfo,
  RepairOrder,
} from '../types/gms.ts';

interface GeminiCopilotPanelProps {
  roles: CopilotRoleInfo[];
  repairOrders: RepairOrder[];
  initialRepairOrderId?: number | null;
}

const STARTER_PROMPTS: Record<CopilotRoleId, string[]> = {
  diagnostician: [
    'Give me a step-by-step diagnostic flow for P0171 lean bank 1 on a 2.0L turbo.',
    'What checks confirm a failing alternator vs. a weak AGM auxiliary battery?',
    'List inspection criteria for brake rotor runout and caliper slide seizure.',
  ],
  estimator: [
    'Draft a clear, friendly customer explanation for why heat-spotted brake rotors must be replaced with pads.',
    'Break down labor and part considerations for a 60k-mile major service.',
    'Explain Yellow vs. Red DVI findings in plain non-technical language.',
  ],
  assistant: [
    'Draft a concise SMS update letting a customer know their inspection report is ready for approval.',
    'Suggest a bay prioritization rule when an urgent tow-in arrives.',
    'Create a 5-point quality check list before releasing a vehicle.',
  ],
  fast_lookup: [
    'What does OBD-II code P0420 indicate?',
    'Standard brake fluid flush interval and DOT 3 vs DOT 4 difference.',
    'Quick checklist for post-battery-replacement BMS reset.',
  ],
};

export const GeminiCopilotPanel: React.FC<GeminiCopilotPanelProps> = ({
  roles,
  repairOrders,
  initialRepairOrderId = null,
}) => {
  const [selectedRole, setSelectedRole] =
    useState<CopilotRoleId>('diagnostician');
  const [selectedRoId, setSelectedRoId] = useState<number | ''>(
    initialRepairOrderId ?? ''
  );
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [input, setInput] = useState('');
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const threadEndRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (initialRepairOrderId) {
      setSelectedRoId(initialRepairOrderId);
    }
  }, [initialRepairOrderId]);

  useEffect(() => {
    threadEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages, sending]);

  const activeRoleInfo =
    roles.find((r) => r.id === selectedRole) ?? roles[0];

  const handleSend = async (overrideText?: string) => {
    const text = (overrideText ?? input).trim();
    if (!text || sending) return;

    setError(null);
    const userMsg: ChatMessage = {
      id: `user-${Date.now()}`,
      role: 'user',
      text,
      copilotRole: selectedRole,
      createdAt: new Date().toLocaleTimeString([], {
        hour: '2-digit',
        minute: '2-digit',
      }),
    };

    const historySnapshot = messages.map((m) => ({
      role: m.role,
      text: m.text,
    }));

    setMessages((prev) => [...prev, userMsg]);
    if (!overrideText) setInput('');
    setSending(true);

    try {
      const response = await apiFetch<{
        reply: string;
        model: string;
        copilotRole: CopilotRoleId;
      }>('/api/chat', {
        method: 'POST',
        body: JSON.stringify({
          copilotRole: selectedRole,
          message: text,
          history: historySnapshot,
          repairOrderId: selectedRoId === '' ? null : Number(selectedRoId),
        }),
      });

      const assistantMsg: ChatMessage = {
        id: `model-${Date.now()}`,
        role: 'model',
        text: response.reply,
        modelUsed: response.model,
        copilotRole: response.copilotRole,
        createdAt: new Date().toLocaleTimeString([], {
          hour: '2-digit',
          minute: '2-digit',
        }),
      };

      setMessages((prev) => [...prev, assistantMsg]);
    } catch (err: any) {
      setError(err.message || 'Unable to get response from Shop Copilot.');
    } finally {
      setSending(false);
    }
  };

  return (
    <div className="flex flex-col h-[calc(100vh-140px)] min-h-[540px] bg-white border border-slate-200 rounded-xl overflow-hidden">
      {/* Configuration Header */}
      <div className="px-5 py-4 border-b border-slate-200 bg-slate-50/70 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="flex items-start gap-3">
          <div className="w-9 h-9 rounded-lg bg-slate-900 text-white flex items-center justify-center shrink-0">
            <Bot className="w-4 h-4" />
          </div>
          <div>
            <h2 className="text-base font-semibold text-slate-900">
              Shop Copilot Assistant
            </h2>
            <p className="text-xs text-slate-600 mt-0.5">
              {activeRoleInfo?.description ||
                'Multi-turn diagnostic and service advisor assistant'}
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <div className="flex items-center gap-2">
            <label
              htmlFor="copilot-role-select"
              className="text-xs font-medium text-slate-600 whitespace-nowrap"
            >
              Role
            </label>
            <select
              id="copilot-role-select"
              value={selectedRole}
              onChange={(e) => setSelectedRole(e.target.value as CopilotRoleId)}
              className="h-9 px-3 text-xs font-medium text-slate-900 bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-slate-900"
            >
              {roles.map((r) => (
                <option key={r.id} value={r.id}>
                  {r.label} ({r.model})
                </option>
              ))}
            </select>
          </div>

          <div className="flex items-center gap-2">
            <label
              htmlFor="copilot-ro-select"
              className="text-xs font-medium text-slate-600 whitespace-nowrap"
            >
              Job Context
            </label>
            <select
              id="copilot-ro-select"
              value={selectedRoId}
              onChange={(e) =>
                setSelectedRoId(e.target.value ? Number(e.target.value) : '')
              }
              className="h-9 px-3 text-xs text-slate-900 bg-white border border-slate-300 rounded-lg max-w-[240px] focus:outline-none focus:ring-2 focus:ring-slate-900"
            >
              <option value="">General Shop Context</option>
              {repairOrders.map((ro) => (
                <option key={ro.id} value={ro.id}>
                  {ro.roNumber} · {ro.vehicle?.year} {ro.vehicle?.make}{' '}
                  {ro.vehicle?.model}
                </option>
              ))}
            </select>
          </div>

          <button
            type="button"
            onClick={() => {
              setMessages([]);
              setError(null);
            }}
            disabled={messages.length === 0}
            className="h-9 px-3 inline-flex items-center gap-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 disabled:opacity-40 whitespace-nowrap shrink-0"
          >
            <Eraser className="w-3.5 h-3.5" />
            Clear Thread
          </button>
        </div>
      </div>

      {/* Scrollable Conversation Thread */}
      <div className="flex-1 overflow-y-auto px-5 py-5 space-y-5 bg-white">
        {messages.length === 0 ? (
          <div className="max-w-2xl mx-auto py-8">
            <div className="text-center mb-6">
              <div className="w-11 h-11 rounded-xl bg-slate-100 text-slate-700 flex items-center justify-center mx-auto mb-3">
                <Wrench className="w-5 h-5" />
              </div>
              <h3 className="text-base font-semibold text-slate-900">
                Ready as {activeRoleInfo?.label || 'Shop Copilot'}
              </h3>
              <p className="text-sm text-slate-600 mt-1">
                Ask diagnostic, estimating, or repair order questions. History is
                preserved across turns in this thread.
              </p>
            </div>

            <div className="grid gap-2.5">
              {(STARTER_PROMPTS[selectedRole] || []).map((prompt, idx) => (
                <button
                  key={idx}
                  type="button"
                  onClick={() => handleSend(prompt)}
                  className="text-left px-4 py-3 text-sm text-slate-700 bg-slate-50 hover:bg-slate-100 border border-slate-200 rounded-lg transition-colors"
                >
                  {prompt}
                </button>
              ))}
            </div>
          </div>
        ) : (
          messages.map((msg) => (
            <div
              key={msg.id}
              className={`flex gap-3 ${
                msg.role === 'user' ? 'justify-end' : 'justify-start'
              }`}
            >
              {msg.role === 'model' && (
                <div className="w-8 h-8 rounded-lg bg-slate-900 text-white flex items-center justify-center shrink-0 mt-0.5">
                  <Bot className="w-4 h-4" />
                </div>
              )}

              <div
                className={`max-w-2xl rounded-xl px-4 py-3 text-sm leading-relaxed ${
                  msg.role === 'user'
                    ? 'bg-slate-900 text-white'
                    : 'bg-slate-50 text-slate-800 border border-slate-200'
                }`}
              >
                <div className="flex items-center gap-2 text-[11px] mb-1.5 opacity-75 font-mono">
                  <span>
                    {msg.role === 'user'
                      ? 'You'
                      : roles.find((r) => r.id === msg.copilotRole)?.label ||
                        'Copilot'}
                  </span>
                  {msg.modelUsed && (
                    <>
                      <span aria-hidden="true">·</span>
                      <span>{msg.modelUsed}</span>
                    </>
                  )}
                  <span aria-hidden="true">·</span>
                  <span>{msg.createdAt}</span>
                </div>
                <div className="whitespace-pre-wrap">{msg.text}</div>
              </div>

              {msg.role === 'user' && (
                <div className="w-8 h-8 rounded-lg bg-slate-200 text-slate-700 flex items-center justify-center shrink-0 mt-0.5">
                  <UserIcon className="w-4 h-4" />
                </div>
              )}
            </div>
          ))
        )}

        {sending && (
          <div className="flex items-start gap-3">
            <div className="w-8 h-8 rounded-lg bg-slate-900 text-white flex items-center justify-center shrink-0">
              <Bot className="w-4 h-4" />
            </div>
            <div className="px-4 py-3 rounded-xl bg-slate-50 border border-slate-200 text-sm text-slate-600">
              Analyzing request with {activeRoleInfo?.model}...
            </div>
          </div>
        )}

        <div ref={threadEndRef} />
      </div>

      {/* Error Banner */}
      {error && (
        <div className="mx-5 mb-3 px-4 py-2.5 rounded-lg bg-red-50 border border-red-200 text-xs text-red-700 flex items-center gap-2">
          <AlertCircle className="w-4 h-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {/* Composer */}
      <form
        onSubmit={(e) => {
          e.preventDefault();
          handleSend();
        }}
        className="p-4 border-t border-slate-200 bg-slate-50/70 flex items-end gap-3"
      >
        <textarea
          value={input}
          onChange={(e) => setInput(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && !e.shiftKey) {
              e.preventDefault();
              handleSend();
            }
          }}
          rows={2}
          placeholder="Ask about diagnostics, torque procedures, customer estimate notes, or DTC codes..."
          className="flex-1 resize-none px-3.5 py-2.5 text-sm text-slate-900 bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-slate-900"
        />
        <button
          type="submit"
          disabled={sending || !input.trim()}
          className="h-10 px-4 inline-flex items-center gap-2 text-sm font-medium text-white bg-slate-900 rounded-lg hover:bg-slate-800 disabled:opacity-40 whitespace-nowrap shrink-0"
        >
          <Send className="w-4 h-4" />
          Send
        </button>
      </form>
    </div>
  );
};
