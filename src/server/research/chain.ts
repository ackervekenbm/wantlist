// Copyright © 2026 Bram Van Den Ackerveken (https://github.com/ackervekenbm)
// SPDX-License-Identifier: AGPL-3.0-or-later

import type { ApiKeyState } from '../../types'
import { GeminiProvider } from './gemini'
import { ModelRouter, type LlmProvider } from './llm'
import { OpenAiCompatProvider } from './openai'

export const DEFAULT_GEMINI_CHAIN = 'gemini-3.8-flash,gemini-3.5-flash,gemini-3.1-flash-lite'
export const DEFAULT_GROQ_MODEL = 'qwen/qwen3.8-27b'
export const DEFAULT_OPENROUTER_MODEL = 'google/gemma-4-31b-it:free'

/**
 * Builds the ordered provider chain from env:
 *   GEMINI_MODEL (primary override) -> MODEL_CHAIN (Gemini models) ->
 *   GROQ_API_KEY entry -> OPENROUTER_API_KEY entry.
 * Returns [] when no LLM provider is configured.
 */
export function buildProviderChain(env: NodeJS.ProcessEnv = process.env): LlmProvider[] {
  const chain: LlmProvider[] = []

  const geminiKey = env.GEMINI_API_KEY
  if (geminiKey) {
    const split = (list: string) => list.split(',').map((m) => m.trim()).filter(Boolean)
    // Empty counts as unset (a compose file passes `${MODEL_CHAIN:-}` as ""), like every other setting.
    const listed = split(env.MODEL_CHAIN ?? '')
    const configured = listed.length > 0 ? listed : split(DEFAULT_GEMINI_CHAIN)
    const primary = env.GEMINI_MODEL?.trim()
    const models = primary ? [primary, ...configured.filter((m) => m !== primary)] : configured
    for (const model of models) {
      const modelSource = model === primary || listed.includes(model) ? 'env' : 'default'
      chain.push(new GeminiProvider({ apiKey: geminiKey, model, modelSource }))
    }
  }

  if (env.GROQ_API_KEY) {
    const picked = env.GROQ_MODEL?.trim()
    const model = picked || DEFAULT_GROQ_MODEL
    chain.push(
      new OpenAiCompatProvider({
        id: `groq:${model}`,
        baseUrl: 'https://api.groq.com/openai/v1',
        apiKey: env.GROQ_API_KEY,
        model,
        modelSource: picked ? 'env' : 'default',
      }),
    )
  }

  if (env.OPENROUTER_API_KEY) {
    const picked = env.OPENROUTER_MODEL?.trim()
    const model = picked || DEFAULT_OPENROUTER_MODEL
    chain.push(
      new OpenAiCompatProvider({
        id: `openrouter:${model}`,
        baseUrl: 'https://openrouter.ai/api/v1',
        apiKey: env.OPENROUTER_API_KEY,
        model,
        modelSource: picked ? 'env' : 'default',
      }),
    )
  }

  return chain
}

export function buildModelRouter(
  env: NodeJS.ProcessEnv = process.env,
  onEvent?: (message: string) => void,
): ModelRouter | null {
  const chain = buildProviderChain(env)
  return chain.length > 0 ? new ModelRouter({ chain, onEvent }) : null
}

const KEY_NAMES = ['GEMINI_API_KEY', 'GROQ_API_KEY', 'OPENROUTER_API_KEY', 'SERPER_API_KEY']

/** Which keys are set, for the Settings page; values never leave this function. */
export function apiKeys(env: NodeJS.ProcessEnv): ApiKeyState[] {
  return KEY_NAMES.map((name) => ({ name, set: Boolean(env[name]?.trim()) }))
}
