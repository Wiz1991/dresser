import type { LanguageModelUsage, StepResult, TelemetryOptions, ToolSet } from 'ai';
import { getCurrentTask } from '../analytics/task.ts';
import type { AppContext } from '../context.ts';
import { getCurrentUserId, runAsUser } from '../current-user.ts';
import { getRefusal } from './failures.ts';

interface Asked {
  what: string;
  from: string;
  model: string;
}

interface Use {
  ms?: number;
  input?: number;
  cacheRead?: number;
  cacheWritten?: number;
  output?: number;
  reasoning?: number;
  searches?: number;
  pictures?: number;
  usd?: number;
  finish?: string;
  problem?: string;
}

const removeEmpty = <T extends object>(values: T) =>
  Object.fromEntries(Object.entries(values).filter(([, value]) => value !== undefined));

function getTokens({ inputTokenDetails, outputTokenDetails, ...usage }: LanguageModelUsage): Use {
  return {
    input: usage.inputTokens,
    cacheRead: inputTokenDetails.cacheReadTokens,
    cacheWritten: inputTokenDetails.cacheWriteTokens,
    output: usage.outputTokens,
    reasoning: outputTokenDetails.reasoningTokens,
  };
}

function countSearches({ usage, toolCalls }: StepResult<ToolSet>) {
  const told = usage.raw?.server_tool_use as { web_search_requests?: number } | null | undefined;
  const called = toolCalls.filter(call => call.providerExecuted).length;
  return told?.web_search_requests ?? (called || undefined);
}

export const getProblem = (error: unknown) => {
  const refused = getRefusal(error);
  return refused ? `${refused.status} ${refused.code}`.trim() : ((error as Error)?.name ?? 'Error');
};

export function createUseRecorder(
  { analytics, log }: Pick<AppContext, 'analytics' | 'log'>,
  { what, from, model }: Asked,
) {
  const user = getCurrentUserId();
  const task = getCurrentTask();

  return (use: Use) => {
    log.info(removeEmpty({ what, from, model, task: task.name, user, ...use }), 'ai');

    runAsUser(user, () =>
      analytics.captureAi(
        removeEmpty({
          $ai_trace_id: task.id,
          $ai_trace_name: task.name,
          $ai_span_name: what,
          $ai_model: model,
          $ai_provider: from,
          $ai_latency: use.ms === undefined ? undefined : use.ms / 1000,
          $ai_input_tokens: use.input,
          $ai_cache_read_input_tokens: use.cacheRead,
          $ai_cache_creation_input_tokens: use.cacheWritten,
          $ai_cache_reporting_exclusive: false,
          $ai_output_tokens: use.output,
          $ai_reasoning_tokens: use.reasoning,
          $ai_web_search_count: use.searches,
          $ai_total_cost_usd: use.usd,
          $ai_stop_reason: use.finish,
          $ai_is_error: use.problem !== undefined,
          $ai_error: use.problem,
          feature: what,
          task: task.name,
          pictures: use.pictures,
        }),
      ),
    );
  };
}

export function recordSteps(
  context: Pick<AppContext, 'analytics' | 'log'>,
  asked: Asked,
): TelemetryOptions {
  const record = createUseRecorder(context, asked);
  let started = Date.now();

  return {
    functionId: asked.what,
    integrations: {
      onStepStart: () => {
        started = Date.now();
      },
      onStepEnd: step =>
        record({
          ...getTokens(step.usage),
          ms: Math.round(step.performance.responseTimeMs),
          searches: countSearches(step as StepResult<ToolSet>),
          usd: (step.usage.raw as { cost?: number } | undefined)?.cost,
          finish: step.finishReason,
        }),
      onStepError: ({ error }) => record({ ms: Date.now() - started, problem: getProblem(error) }),
      onAbort: () => record({ ms: Date.now() - started, problem: 'stopped' }),
    },
  };
}
