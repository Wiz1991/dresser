import { createAnthropic } from '@ai-sdk/anthropic';
import { createGoogle } from '@ai-sdk/google';
import { createOpenAI } from '@ai-sdk/openai';
import { createOpenAICompatible } from '@ai-sdk/openai-compatible';
import { createOpenRouter } from '@openrouter/ai-sdk-provider';
import type { LanguageModel, ProviderMetadata, ToolSet } from 'ai';
import { IN_FLIGHT } from './failures.ts';
import type { Chosen, Job } from './models.ts';
import { getOwnServer, getServiceAccess } from './services.ts';

(globalThis as { AI_SDK_LOG_WARNINGS?: boolean }).AI_SDK_LOG_WARNINGS = false;

export type Effort = 'low' | 'medium' | 'high';

export interface Web {
  maxUses: number;
  country?: string;
  domains?: string[];
}

interface Question {
  job?: Job;
  effort?: Effort;
  web?: Web;
  hasManySteps?: boolean;
}

interface Connection {
  model: LanguageModel;
  tools?: ToolSet;
  providerOptions?: ProviderMetadata;
  reasoning?: Effort;
  words?: string;
  keepInstructions?: ProviderMetadata;
}

export function connectModel({ from, model }: Chosen, question: Question): Connection {
  const { job, web, hasManySteps, effort = job === 'think' ? 'medium' : 'low' } = question;
  const sites = web?.domains?.length ? web.domains : undefined;
  const country = web?.country?.toUpperCase();
  const place = country ? { type: 'approximate' as const, country } : undefined;

  switch (from) {
    case 'anthropic': {
      const provider = createAnthropic(getServiceAccess(from));
      const isRecent = getClaudeVersion(model) >= 4.6;
      const search = isRecent
        ? provider.tools.webSearch_20260318
        : provider.tools.webSearch_20250305;

      return {
        model: provider(model),
        tools: web && {
          web_search: search({
            maxUses: web.maxUses,
            allowedDomains: sites,
            userLocation: place,
          }),
        },
        providerOptions: {
          anthropic: {
            structuredOutputMode: 'outputFormat',
            ...(isRecent && { effort }),
            fallbacks: 'default',
            ...(hasManySteps && { cacheControl: { type: 'ephemeral' } }),
          },
        },
        keepInstructions: { anthropic: { cacheControl: { type: 'ephemeral' } } },
      };
    }
    case 'openai': {
      const provider = createOpenAI(getServiceAccess(from));

      return {
        model: provider.responses(model),
        reasoning: effort,
        tools: web && {
          web_search: provider.tools.webSearch({
            filters: sites && { allowedDomains: sites },
            userLocation: place,
          }),
        },
        providerOptions: {
          openai: {
            store: false,
            reasoningSummary: null,
            ...(web && { maxToolCalls: web.maxUses }),
          },
        },
      };
    }
    case 'gemini': {
      const provider = createGoogle(getServiceAccess(from));

      const limits = [
        `Search at most ${web?.maxUses} times.`,
        sites && `Search only on ${sites.join(', ')}.`,
        country && `The person is in ${country}.`,
      ];

      return {
        model: provider(model),
        reasoning: effort,
        tools: web && { google_search: provider.tools.googleSearch({}) },
        words: web && limits.filter(Boolean).join(' '),
        ...(web &&
          /gemini-[12]\b/.test(model) && {
            providerOptions: { google: { structuredOutputs: false } },
          }),
      };
    }
    case 'openrouter': {
      const provider = openRouter();

      const parameters = web && {
        max_results: 8,
        max_total_results: 8 * web.maxUses,
        ...(sites && { allowed_domains: sites }),
        ...(place && { user_location: place }),
      };

      return {
        model: provider.chat(model, { reasoning: { effort } }),
        tools: web && { web_search: provider.tools.webSearch({ parameters } as object) },
        words: web && `Search at most ${web.maxUses} times.`,
        ...(hasManySteps &&
          model.startsWith('anthropic/') && {
            providerOptions: { openrouter: { cache_control: { type: 'ephemeral' } } },
            keepInstructions: { openrouter: { cacheControl: { type: 'ephemeral' } } },
          }),
      };
    }
    case 'other': {
      const { url, key } = getOwnServer()!;

      const provider = createOpenAICompatible({
        name: 'other',
        baseURL: url,
        apiKey: key,
        supportsStructuredOutputs: true,
        fetch: fetchHere,
      });

      return { model: provider(model) };
    }
  }
}

const getClaudeVersion = (model: string) => {
  const match = /-(\d+)(?:-(\d{1,2}))?(?:-|$)/.exec(model);
  return match ? Number(match[1]) + Number(match[2] ?? 0) / 10 : 9;
};

export const openRouter = (send = fetchInTurn) =>
  createOpenRouter({ ...getServiceAccess('openrouter'), fetch: send });

export async function fetchInTurn(...[target, options]: Parameters<typeof fetch>) {
  const response = await fetch(target, options);
  if (response.status !== 402) {
    return response;
  }

  const body = await response.text();
  const status = body.includes(IN_FLIGHT) ? 429 : 402;
  return new Response(body, { status, headers: response.headers });
}

export const fetchHere: typeof fetch = (target, options) =>
  fetch(target, { ...options, redirect: 'error' });

export const createTestTag = ({ from }: Chosen, what: string) =>
  process.env.DRESSER_FAKES || process.env[`${from.toUpperCase()}_BASE_URL`]
    ? { 'x-dresser-what': what }
    : undefined;
