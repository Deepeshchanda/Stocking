/**
 * Asks the published "StockKing Data Agent" (Fabric data agent over stockking_lh) a question through
 * its MCP endpoint, using the app identity's Fabric token. The token never leaves the server, and
 * questions and answers are bounded and never logged.
 */
import { WORKSPACE_ID } from './screener.js';

export const DATA_AGENT_ID = '108422bf-cb61-4ccf-a7e1-64cd4bfc618e';
export const DATA_AGENT_ENDPOINT = `https://api.fabric.microsoft.com/v1/mcp/workspaces/${WORKSPACE_ID}/dataagents/${DATA_AGENT_ID}/agent`;

export const MAX_QUESTION = 500;
const MAX_ANSWER = 20_000;
/** A data-agent answer usually takes 30-90 s; allow up to 4 minutes before giving up. */
const DEADLINE_MS = 240_000;

export interface AgentAnswer {
  ok: boolean;
  error: null | string;
  question: string;
  /** Markdown text from the agent (tables, bold, lists). */
  answer: string;
  seconds: null | number;
}

type JsonRpcResponse = { id?: number; result?: unknown; error?: { code?: number; message?: string } };
type McpResponse = { status: number; sessionId: string | null; body: JsonRpcResponse | null };

function parseJsonRpc(text: string): JsonRpcResponse | null {
  const trimmed = text.trim();
  if (!trimmed) return null;
  const dataLines = trimmed
    .split(/\r?\n/)
    .filter((line) => line.startsWith('data:'))
    .map((line) => line.slice('data:'.length).trim());
  const parsed: unknown = JSON.parse(dataLines.at(-1) ?? trimmed);
  return parsed && typeof parsed === 'object' ? (parsed as JsonRpcResponse) : null;
}

async function post(token: string, payload: Record<string, unknown>, signal: AbortSignal, sessionId: string | null): Promise<McpResponse> {
  const response = await fetch(DATA_AGENT_ENDPOINT, {
    method: 'POST',
    headers: {
      Accept: 'application/json, text/event-stream',
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json',
      'MCP-Protocol-Version': '2025-03-26',
      ...(sessionId ? { 'Mcp-Session-Id': sessionId } : {}),
    },
    body: JSON.stringify(payload),
    signal,
  });
  const nextSession = response.headers.get('mcp-session-id') ?? sessionId;
  if (!response.ok) return { status: response.status, sessionId: nextSession, body: null };
  const type = response.headers.get('content-type')?.toLowerCase() ?? '';
  const text = await response.text();
  const isJsonRpc = type.includes('application/json') || type.includes('text/event-stream');
  return { status: response.status, sessionId: nextSession, body: isJsonRpc ? parseJsonRpc(text) : null };
}

const fail = (question: string, error: string): AgentAnswer => ({ ok: false, error, question, answer: '', seconds: null });

function statusMessage(status: number): string {
  if (status === 401 || status === 403) return 'The app is not allowed to use the StockKing Data Agent. Ask the workspace admin to give the app access to it.';
  if (status === 404) return 'The StockKing Data Agent was not found or is not published.';
  if (status === 429) return 'The data agent is busy right now. Try again in a minute.';
  return `The data agent did not answer (HTTP ${status}). Try again.`;
}

/** Runs initialize → notifications/initialized → tools/list → tools/call and returns the text answer. */
export async function askDataAgent(token: string, rawQuestion: string): Promise<AgentAnswer> {
  const question = rawQuestion.replace(/\s+/g, ' ').trim().slice(0, MAX_QUESTION);
  if (question.length < 3) return fail(question, 'Type a question first.');
  const started = Date.now();
  const signal = AbortSignal.timeout(DEADLINE_MS);
  try {
    const init = await post(
      token,
      { jsonrpc: '2.0', id: 1, method: 'initialize', params: { protocolVersion: '2025-03-26', capabilities: {}, clientInfo: { name: 'stockking-app', version: '1.0.0' } } },
      signal,
      null
    );
    if (init.status >= 400 || !init.body || init.body.error) return fail(question, statusMessage(init.status >= 400 ? init.status : 500));
    let session = init.sessionId;

    const ack = await post(token, { jsonrpc: '2.0', method: 'notifications/initialized' }, signal, session);
    if (ack.status >= 400) return fail(question, statusMessage(ack.status));
    session = ack.sessionId;

    const list = await post(token, { jsonrpc: '2.0', id: 2, method: 'tools/list' }, signal, session);
    const tools = (list.body?.result as { tools?: { name?: string; inputSchema?: { properties?: Record<string, unknown>; required?: string[] } }[] } | undefined)?.tools ?? [];
    const tool = tools.find((t) => typeof t.name === 'string');
    if (list.status >= 400 || !tool?.name) return fail(question, list.status >= 400 ? statusMessage(list.status) : 'The data agent offered no way to ask a question.');
    const argument = tool.inputSchema?.required?.[0] ?? Object.keys(tool.inputSchema?.properties ?? {})[0] ?? 'userQuestion';
    session = list.sessionId;

    const call = await post(token, { jsonrpc: '2.0', id: 3, method: 'tools/call', params: { name: tool.name, arguments: { [argument]: question } } }, signal, session);
    if (call.status >= 400 || !call.body) return fail(question, statusMessage(call.status >= 400 ? call.status : 500));
    if (call.body.error) return fail(question, 'The data agent could not answer that question. Try rephrasing it.');
    const result = call.body.result as { content?: { type?: string; text?: string }[]; isError?: boolean } | undefined;
    const answer = (result?.content ?? [])
      .filter((c) => c.type === 'text' && typeof c.text === 'string')
      .map((c) => c.text as string)
      .join('\n\n')
      .trim()
      .slice(0, MAX_ANSWER);
    if (result?.isError || !answer) return fail(question, 'The data agent could not answer that question. Try rephrasing it.');
    return { ok: true, error: null, question, answer, seconds: Math.round((Date.now() - started) / 100) / 10 };
  } catch (error) {
    const timedOut = error instanceof Error && (error.name === 'TimeoutError' || error.name === 'AbortError');
    return fail(question, timedOut ? 'The data agent took too long to answer. Try a narrower question.' : 'Could not reach the data agent. Try again.');
  }
}
