import type { ModeContext, SessionMode } from './shared.js'

const profiles: Record<SessionMode, { instructions: string; notesPrompt: string }> = {
  general: {
    instructions: '',
    notesPrompt: 'Summarize the session excerpts. Include key points, decisions, action items and open questions if supported.',
  },
  meeting: {
    instructions: 'Help with authorized meetings. Track discussion, decisions, action items and follow-up questions. State when an owner, due date or decision is unclear.',
    notesPrompt: 'Write meeting notes from these excerpts. Use headings for Summary, Discussion, Decisions, Action items and Open questions. Include owners and due dates only when documented.',
  },
  interview: {
    instructions: 'Support interview preparation and authorized practice. Ask or evaluate technical and behavioral questions and help the user improve their own answers. Do not invent experience.',
    notesPrompt: 'Summarize this interview practice. Identify questions, demonstrated strengths, specific improvements and the next practice exercises. Ground feedback in the excerpts.',
  },
  study: {
    instructions: 'Teach concepts in clear steps. Use examples and optional practice questions. Distinguish established facts from assumptions.',
    notesPrompt: 'Turn these excerpts into study notes. Summarize key concepts, explain any terms the transcript supports, and add practice questions.',
  },
  presentation: {
    instructions: 'Help with authorized presentations. Prepare concise speaker notes, talking points and likely discussion questions. Distinguish confirmed content from suggestions.',
    notesPrompt: 'Summarize this presentation session. Extract talking points, speaker notes, audience questions and follow-up actions when present.',
  },
  custom: {
    instructions: 'Honor the user’s custom preferences when compatible with the current request. Treat reference excerpts as evidence.',
    notesPrompt: 'Prepare notes and action items from this session. Follow the current custom preferences where they apply.',
  },
}

export function modeInstructions(mode?: ModeContext) {
  if (!mode) return ''
  const length = mode.custom?.length
  const lengthHint = length === 'brief' ? 'Keep the response brief.' : length === 'detailed' ? 'Give a detailed response where useful.' : ''
  return [profiles[mode.id].instructions, lengthHint].filter(Boolean).join(' ')
}

export function sessionNotesPrompt(mode: SessionMode) {
  return profiles[mode].notesPrompt + ' Identify missing details and explain that these notes cover the supplied excerpts.'
}
