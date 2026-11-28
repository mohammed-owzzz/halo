import { MAX_CONTEXT_CHARACTERS, MAX_CONTEXT_EXCERPTS, MAX_EXCERPT_LENGTH } from './shared.js'
import type { ContextExcerpt, ConversationMessage, ReplyContext, ReplyStyle } from './shared.js'

export type LocalContextSource = { id: string; kind: 'transcript' | 'document'; label: string; text: string }
export const MAX_LOCAL_SOURCES = MAX_CONTEXT_EXCERPTS - 1
export const MAX_LOCAL_SOURCE_CHARACTERS = 24_000

const common = new Set(['this', 'that', 'what', 'when', 'where', 'how', 'why', 'about', 'with', 'could', 'would', 'should', 'the', 'and', 'for', 'from', 'have', 'will', 'please', 'can', 'you'])

function words(value: string) {
  return new Set((value.toLowerCase().match(/[\p{L}\p{N}]{3,}/gu) ?? []).filter(word => !common.has(word)))
}

const sentenceBreak = /\n+|(?<=[.!?])\s+/u
const contextKey = (value: string) => value.trim().toLowerCase().replace(/\s+/g, ' ')

function remember(text: string, seen: Set<string>) {
  seen.add(contextKey(text))
  for (const sentence of text.split(sentenceBreak)) {
    if (sentence.trim()) seen.add(contextKey(sentence))
  }
}

function excerpt(text: string, focus: Set<string>, seen: Set<string>, limit: number, document: boolean) {
  if (limit <= 0 || seen.has(contextKey(text))) return ''
  if (document && text.length <= limit) {
    remember(text, seen)
    return text
  }

  const lines = document
    ? text.split(/\n\s*\n/u).flatMap(paragraph => paragraph.length <= limit ? [paragraph] : paragraph.split(sentenceBreak))
    : text.split(sentenceBreak)
  const ranked = lines.flatMap((line, index) => {
    const value = line.trim().slice(0, limit)
    if (!value) return []
    let relevance = 0
    for (const word of words(value)) if (focus.has(word)) relevance++
    return [{ value, index, relevance }]
  }).sort((a, b) => b.relevance - a.relevance || b.index - a.index)

  const selected: typeof ranked = []
  let remaining = limit
  for (const item of ranked) {
    if (selected.length >= 5) break
    if (item.value.length > remaining || seen.has(contextKey(item.value))) continue
    selected.push(item)
    remember(item.value, seen)
    remaining -= item.value.length + 1
  }
  return selected.sort((a, b) => a.index - b.index).map(item => item.value).join('\n')
}

export function buildReplyContext(
  prompt: string,
  history: readonly ConversationMessage[],
  sources: readonly LocalContextSource[],
  includeHistory: boolean,
  style: ReplyStyle,
): { messages: ConversationMessage[]; context: ReplyContext } {
  const current: ConversationMessage = { role: 'user', text: prompt.trim() }
  const excerpts: ContextExcerpt[] = []
  const seen = new Set<string>()
  const focus = words(current.text)
  let remaining = MAX_CONTEXT_CHARACTERS - current.text.length

  function include(kind: ContextExcerpt['kind'], label: string, text: string) {
    const name = label.slice(0, 120)
    const selected = excerpt(text.trim(), focus, seen, Math.min(MAX_EXCERPT_LENGTH, remaining - name.length), kind === 'document')
    if (!selected) return
    remaining -= selected.length + name.length
    excerpts.push({ kind, label: name, text: selected })
  }

  for (const source of sources.slice(0, MAX_LOCAL_SOURCES)) include(source.kind, source.label, source.text)

  const recent: ConversationMessage[] = []
  let cursor = includeHistory ? history.length : 0
  while (cursor >= 2 && recent.length < 8 && remaining >= 120) {
    const user = history[cursor - 2]
    const assistant = history[cursor - 1]
    if (user.role !== 'user' || assistant.role !== 'assistant') break
    const question = user.text.slice(0, Math.min(2000, Math.floor(remaining / 2)))
    const answer = assistant.text.slice(0, Math.min(3000, remaining - question.length))
    if (!question.trim() || !answer.trim()) break
    recent.unshift({ role: 'user', text: question }, { role: 'assistant', text: answer })
    remaining -= question.length + answer.length
    cursor -= 2
  }

  if (cursor > 0 && remaining >= 120) {
    const older = history.slice(0, cursor).map(item => `${item.role === 'user' ? 'User' : 'Assistant'}: ${item.text.slice(0, 600)}`).join('\n')
    include('memory', 'Earlier conversation excerpts', older)
  }

  return { messages: [...recent, current], context: { style, excerpts } }
}

export function contextWithinBudget(context: ReplyContext, messages: readonly ConversationMessage[]) {
  return context.excerpts.length <= MAX_CONTEXT_EXCERPTS &&
    context.excerpts.every(source => source.label.length <= 120 && source.text.length <= MAX_EXCERPT_LENGTH) &&
    messages.reduce((length, message) => length + message.text.length, 0) +
      context.excerpts.reduce((length, source) => length + source.label.length + source.text.length, 0) +
      (context.answerInstructions?.length ?? 0) <= MAX_CONTEXT_CHARACTERS
}

export function applySavedKnowledge(
  messages: ConversationMessage[], context: ReplyContext, instructions: string,
  sources: readonly LocalContextSource[], question: string,
) {
  const result: ReplyContext = { style: context.style, excerpts: [...context.excerpts] }
  if (instructions) result.answerInstructions = instructions
  const turns = [...messages]
  while (turns.length > 1 && !contextWithinBudget(result, turns)) turns.splice(0, 2)
  while (result.excerpts.length && !contextWithinBudget(result, turns)) result.excerpts.pop()
  const reference = buildReplyContext(question, [], sources, false, 'standard')
  for (const excerpt of reference.context.excerpts) {
    if (result.excerpts.some(item => item.label === excerpt.label && item.text === excerpt.text)) continue
    const excerpts = result.excerpts.filter(item => item.kind !== 'memory')
    if (excerpts.length >= MAX_CONTEXT_EXCERPTS) break
    const candidate = { ...result, excerpts: [...result.excerpts, excerpt] }
    if (!contextWithinBudget(candidate, turns)) candidate.excerpts = [...excerpts, excerpt]
    while (turns.length > 1 && !contextWithinBudget(candidate, turns)) turns.splice(0, 2)
    if (contextWithinBudget(candidate, turns)) result.excerpts = candidate.excerpts
  }
  return { messages: turns, context: result }
}
