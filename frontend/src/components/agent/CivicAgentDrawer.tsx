import { Bot, Send, Sparkles, X } from 'lucide-react'
import { useState, type FormEvent } from 'react'
import { useReports } from '../../context/ReportsContext'
import { answerCivicQuery, type AgentReply } from '../../services/civicAgentService'

interface ChatMessage {
  id: string
  sender: 'user' | 'agent'
  text: string
  reply?: AgentReply
}

const SUGGESTED_PROMPTS = [
  'Show critical issues',
  'Which ward has the worst health?',
  'Any overdue SLA reports?',
  'Find duplicate reports',
  'Show water leaks',
  'Department workload',
]

export function CivicAgentDrawer() {
  const { reports, activeRole, setSelectedReportId } = useReports()
  const [open, setOpen] = useState(false)
  const [input, setInput] = useState('')
  const [messages, setMessages] = useState<ChatMessage[]>([
    {
      id: 'welcome',
      sender: 'agent',
      text: 'Hi! I am the Civic AI Agent. I query your live report database locally (100% free, zero hallucinations). Ask me about priorities, overdue SLAs, ward health, duplicates, or departments.',
    },
  ])

  const sendPrompt = (query: string) => {
    const trimmed = query.trim()
    if (!trimmed) return
    const reply = answerCivicQuery(trimmed, reports, activeRole)
    setMessages((prev) => [
      ...prev,
      { id: `u-${Date.now()}`, sender: 'user', text: trimmed },
      { id: `a-${Date.now() + 1}`, sender: 'agent', text: reply.text, reply },
    ])
    setInput('')
  }

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault()
    sendPrompt(input)
  }

  return (
    <>
      {/* Floating Action Button */}
      {!open && (
        <button
          type="button"
          onClick={() => setOpen(true)}
          aria-label="Open Civic AI Agent"
          className="liquid-btn-primary fixed right-5 bottom-5 z-40 flex h-13 cursor-pointer items-center gap-2 rounded-full px-4.5 text-sm font-semibold text-white transition-transform hover:scale-105"
        >
          <Sparkles className="h-4.5 w-4.5" />
          <span className="hidden sm:inline">Civic AI Agent</span>
        </button>
      )}

      {/* Glass Chat Drawer */}
      {open && (
        <div className="liquid-glass-strong fixed right-4 bottom-4 z-50 flex h-[540px] max-h-[82vh] w-[calc(100vw-2rem)] max-w-sm flex-col overflow-hidden rounded-3xl animate-fade-in">
          <div className="flex items-center justify-between border-b border-white/65 px-4 py-3.5">
            <div className="flex items-center gap-2.5">
              <div className="liquid-btn-primary flex h-9 w-9 items-center justify-center rounded-2xl text-white">
                <Bot className="h-4.5 w-4.5" />
              </div>
              <div>
                <h3 className="text-sm font-bold text-slate-900">Civic AI Agent</h3>
                <p className="text-[10px] font-medium text-indigo-600">
                  Live local database query · Free
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => setOpen(false)}
              aria-label="Close Civic AI Agent"
              className="cursor-pointer rounded-full p-1.5 text-slate-500 hover:bg-white/70"
            >
              <X className="h-4 w-4" />
            </button>
          </div>

          {/* Messages */}
          <div className="flex-1 space-y-3 overflow-y-auto p-4">
            {messages.map((msg) => (
              <div
                key={msg.id}
                className={`flex ${msg.sender === 'user' ? 'justify-end' : 'justify-start'}`}
              >
                <div
                  className={`max-w-[88%] rounded-2xl px-3.5 py-2.5 text-xs leading-relaxed ${
                    msg.sender === 'user'
                      ? 'liquid-btn-primary text-white'
                      : 'liquid-glass-subtle text-slate-800'
                  }`}
                >
                  <p>{msg.text}</p>

                  {msg.reply?.metrics && msg.reply.metrics.length > 0 && (
                    <div className="mt-2.5 flex flex-wrap gap-1.5">
                      {msg.reply.metrics.map((m) => (
                        <span
                          key={m.label}
                          className="rounded-lg border border-white/80 bg-white/75 px-2 py-1 text-[10px] font-semibold text-slate-800"
                        >
                          {m.label}: <span className="text-indigo-700">{m.value}</span>
                        </span>
                      ))}
                    </div>
                  )}

                  {msg.reply?.matchedReports && msg.reply.matchedReports.length > 0 && (
                    <div className="mt-2.5 space-y-1.5">
                      {msg.reply.matchedReports.map((r) => (
                        <button
                          key={r.id}
                          type="button"
                          onClick={() => {
                            setSelectedReportId(r.id)
                            setOpen(false)
                          }}
                          className="flex w-full cursor-pointer items-center justify-between gap-2 rounded-xl border border-white/80 bg-white/85 px-2.5 py-1.5 text-left text-[11px] hover:bg-white"
                        >
                          <span className="truncate font-medium text-slate-900">
                            <strong className="font-mono text-indigo-600">{r.trackingCode}</strong>{' '}
                            {r.title}
                          </span>
                          <span className="shrink-0 text-[10px] font-semibold text-slate-500">
                            {r.badge}
                          </span>
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            ))}
          </div>

          {/* Quick Prompt Chips */}
          <div className="flex gap-1.5 overflow-x-auto border-t border-white/55 px-3 py-2">
            {SUGGESTED_PROMPTS.map((prompt) => (
              <button
                key={prompt}
                type="button"
                onClick={() => sendPrompt(prompt)}
                className="shrink-0 cursor-pointer rounded-full border border-indigo-200/80 bg-white/70 px-2.5 py-1 text-[10px] font-semibold text-indigo-700 hover:bg-white"
              >
                {prompt}
              </button>
            ))}
          </div>

          {/* Input */}
          <form onSubmit={handleSubmit} className="flex items-center gap-2 border-t border-white/60 p-3">
            <input
              type="text"
              value={input}
              onChange={(e) => setInput(e.target.value)}
              placeholder="Ask about issues, SLAs, wards..."
              className="liquid-input h-9.5 flex-1 rounded-full px-3.5 text-xs focus:outline-none"
            />
            <button
              type="submit"
              aria-label="Send message"
              className="liquid-btn-primary flex h-9.5 w-9.5 cursor-pointer items-center justify-center rounded-full text-white"
            >
              <Send className="h-3.5 w-3.5" />
            </button>
          </form>
        </div>
      )}
    </>
  )
}
