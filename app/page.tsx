'use client'

import Link from 'next/link'
import { Highlights } from './components/Season'
import { useHydrated } from './components/useHydrated'
import Masthead from './components/Masthead'
import { useChat } from 'ai/react'
import type { Message } from 'ai'
import Markdown from 'react-markdown'
import { useEffect, useRef, useState } from 'react'
import { History, X, Copy, ThumbsUp, ThumbsDown, Plus, ArrowUpRight, Trash2 } from 'lucide-react'
import { MAX_CHAT_QUESTION_LENGTH } from '../lib/chat-limits'
import PromptSuggestionsRow, { type Topic } from './components/PromptSuggestionsRow'

type Thread = { id: string, messages: Message[], votes: Record<string, string> }
const storageKey = 'f1gpt-chats-v1'

function emptyThread(): Thread {
  return { id: crypto.randomUUID(), messages: [], votes: {} }
}

export default function Home() {
  return useHydrated() ? <ChatWorkspace/> : <><Masthead/><h1 className="loading">Ask F1GPT</h1></>
}

function restoreChats() {
  try {
    const saved: Thread[] = JSON.parse(localStorage.getItem(storageKey) || '[]')
    if (Array.isArray(saved) && saved.every(t => t?.id && t.votes && Array.isArray(t.messages)
      && t.messages.length && t.messages.every((m: Message) => m?.id && typeof m.content === 'string'
        && ['user','assistant'].includes(m.role)))) {
      const activeId = sessionStorage.getItem('active-chat')
      return { threads:saved, active:saved.find(t=>t.id === activeId) ?? emptyThread(), temporary:false }
    }
  } catch { /* The browser may have disabled storage. */ }
  return { threads:[], active:emptyThread(), temporary:true }
}

function ChatWorkspace() {
  const [initial] = useState(restoreChats)
  const [threads, setThreads] = useState<Thread[]>(initial.threads)
  const [active, setActive] = useState(initial.active)
  const [topic, setTopic] = useState<Topic>('All')
  const history = useRef<HTMLDialogElement>(null)
  const [search,setSearch] = useState('')
  const [temporary, setTemporary] = useState(initial.temporary)

  useEffect(() => {
    if (temporary) return
    try {
      sessionStorage.setItem('active-chat',active.id)
      localStorage.setItem(storageKey, JSON.stringify(threads))
    } catch { queueMicrotask(() => setTemporary(true)) }
  }, [active, threads, temporary])

  return <Chat key={active.id} initial={active} topic={topic} select={setTopic}
    save={setThreads} temporary={temporary}
    controls={busy => <>
      <button className="history-toggle" aria-label="Chat history" onClick={()=>{setSearch('');history.current?.showModal();history.current?.querySelector('input')?.focus()}}>
        <History size={17}/>History
      </button>
      <button className="new" aria-label="New chat" disabled={busy} onClick={() => { setTopic('All'); setActive(emptyThread()) }}><Plus size={17}/><span>New chat</span></button>
      <dialog className="history" ref={history} aria-labelledby="history-title">
        <div className="pit-row"><h2 id="history-title">Chat history</h2>
          <button aria-label="Close history" onClick={()=>history.current?.close()}><X size={20}/></button>
        </div>
        <p>{temporary ? 'Saved for this session only.' : 'The last 25 chats are saved in this browser.'}</p>
        <input type="search" aria-label="Search chats" placeholder="Search your questions" value={search} onChange={e=>setSearch(e.target.value)}/>
        <div className="recent">
        {threads.filter(t=>t.messages.some(m=>m.role==='user' && m.content.toLowerCase().includes(search.trim().toLowerCase()))).map(t => <div key={t.id}>
          <button disabled={busy} aria-current={active.id === t.id} onClick={() => {history.current?.close();setActive(t)}}>
            <span>{t.messages[0].content}</span>
          </button>
          <button disabled={busy} aria-label={`Delete chat: ${t.messages[0].content}`} onClick={() => {
            if (!confirm('Delete this conversation from this browser?')) return
            setThreads(old => old.filter(item => item.id !== t.id))
            if (active.id === t.id) setActive(emptyThread())
          }}><Trash2 size={15}/></button>
        </div>)}
      </div>
      <p className="empty-history">{threads.length?'No matching questions.':'Your first question will appear here.'}</p>
      </dialog>
    </>}/>
}

type Props = {
  initial: Thread, topic: Topic, select: (topic: Topic) => void, temporary: boolean,
  save: React.Dispatch<React.SetStateAction<Thread[]>>, controls: (busy: boolean) => React.ReactNode
}

function ResultTable({text}:{text:string}) {
  const [headers,...rows] = text.trim().split('\n').map(row=>row.split('\t'))
  const points = headers.indexOf('Points')
  const name = Math.max(headers.indexOf('Driver'),headers.indexOf('Team'))
  const totals = rows.filter(r=>r[0]==='Total')
  const chart = totals.length ? totals : rows
  const max = Math.max(...chart.map(r=>Number(r[points])||0))
  return <>
    <div className="table-scroll"><table>
      <thead><tr>{headers.map((h,i)=><th key={i} scope="col">{h}</th>)}</tr></thead>
      <tbody>{rows.map((r,i)=><tr key={i} className={r[0]==='Total'?'total':''}>{r.map((v,j)=><td key={j}>{v}</td>)}</tr>)}</tbody>
    </table></div>
    {points>=0 && name>=0 && chart.length>1 && max>0 && <figure className="points-chart">
      <figcaption>Points</figcaption>
      {chart.slice(0,10).map((r,i)=><div key={i}>
        <span>{r[name]}</span><meter min={0} max={max} value={Number(r[points])||0} aria-label={r[name]+' points'}/><b>{r[points]}</b>
      </div>)}
    </figure>}
  </>
}

function PointsChart({ answer }: { answer: string }) {
  if (!answer.includes('[OpenF1]')) return null
  const rows = Array.from(answer.matchAll(/^\*\*P\d+ · (.+?)\*\*.*? · ([\d.]+) points/gm))
  if (rows.length < 2) return null
  const max = Math.max(1, ...rows.map(row => Number(row[2])))
  return <figure className="points-chart" aria-label="Championship points">
    {rows.map(([,name,value]) => <div key={name}>
      <span>{name}</span><meter aria-label={name + ' points'} min={0} max={max} value={Number(value)}/><b>{value}</b>
    </div>)}
  </figure>
}

function followUps(answer: string) {
  if (answer.includes('**Formula 1 results**') || answer.includes('**Grand Prix results**')) return ['What about the previous season?', 'Who leads the drivers’ standings?']
  if (answer.includes('/season/races')) return ['Show the next 3 races', 'Who leads the drivers’ standings?']
  if (answer.includes('/season/teams')) return ['Top 5 constructors', 'Compare Ferrari and McLaren']
  if (answer.includes('/season/drivers')) return ['Top 5 drivers', 'Who leads the constructors’ standings?']
  if (/rate limit|request limit|built-in answers|AI unavailable|simplify that answer|in simpler terms\?|connected model/i.test(answer)) return []
  return ['Give me an example', 'Explain that more simply']
}

function Chat({ initial, topic, select, save, controls, temporary }: Props) {
  const { messages, input, handleInputChange, handleSubmit, isLoading, append, error, reload } = useChat({
    id: initial.id,
    initialMessages: initial.messages,
    streamProtocol: 'text',
    keepLastMessageOnError: true,
    experimental_prepareRequestBody: ({ messages }) => ({
      priorAnswer: messages.filter(m => m.role === 'assistant').at(-1)?.content.slice(0,900) ?? '',
      timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone,
      messages: messages.filter(m => m.role === 'user').slice(-5).map(({ role, content }) => ({ role, content })),
    }),
  })
  const [votes, setVotes] = useState(initial.votes)
  const [notice, setNotice] = useState('')
  const box = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (box.current && messages.length) {
      const last = Array.from(box.current.querySelectorAll<HTMLElement>('.user')).at(-1)
      if (last) box.current.scrollTop = last.offsetTop - 18
    }
    if (!messages.length || isLoading || (messages === initial.messages && votes === initial.votes)) return
    save(old => [{ id: initial.id, messages, votes }, ...old.filter(t => t.id !== initial.id)].slice(0, 25))
  }, [messages, votes, initial, isLoading, save])

  useEffect(() => {
    if (!notice) return
    const timer = setTimeout(() => setNotice(''), 2200)
    return () => clearTimeout(timer)
  }, [notice])

  const lastMessage = messages.at(-1)
  const suggestions = lastMessage?.role === 'assistant' ? followUps(lastMessage.content) : []
  const composer = <form className="chat-input" onSubmit={handleSubmit}>
        <input aria-label="Ask a Formula 1 question" placeholder={messages.length ? "Ask a follow-up…" : "Ask an F1 question…"} value={input}
          maxLength={MAX_CHAT_QUESTION_LENGTH} onChange={handleInputChange} disabled={isLoading}/>
        <button type="submit" aria-label="Send" disabled={isLoading || !input.trim()}><span>Send</span><ArrowUpRight size={21}/></button>
      </form>
  return <>
    <Masthead>{controls(isLoading)}</Masthead>
    <main className={messages.length?'chat-page conversation':'chat-page home'}>
    <section className="chat-container" aria-label="F1GPT chat">
      <div className="chat-box" ref={box}>
        {!messages.length && <div className="intro">
          <div className="eyebrow">Formula 1 research</div>
          <h1>Ask F1GPT<span>.</span></h1>
          {composer}
          <PromptSuggestionsRow topic={topic} select={select} ask={content => void append({ role: 'user', content })}/>
        </div>}
        <div role="log" aria-label="Chat conversation">
          {messages.map(msg => <div key={msg.id} className={`message ${msg.role}`}>
            <small>{msg.role === 'user' ? 'You' : 'F1GPT'}</small>
            <div className="content">
              {msg.role === 'assistant' ? <Markdown skipHtml disallowedElements={['img']} components={{
                code: ({className,children}) => className === 'language-f1-table'
                  ? <ResultTable text={String(children)}/> : <code className={className}>{children}</code>,
                pre: ({children}) => <div className="result-block">{children}</div>,
                a: ({ href, children }) => {
                  if (href && /^\/season\/(drivers|teams|races|overview)$/.test(href)) return <Link href={href}>{children}<ArrowUpRight size={14}/></Link>
                  if (!href || !/^https?:\/\//i.test(href) || !URL.canParse(href)) return <>{children}</>
                  const url = new URL(href)
                  const label = String(children) === href ? url.hostname.replace(/^www\./, '') : children
                  return <a href={href} title={href} target="_blank" rel="noopener noreferrer">{label}<ArrowUpRight size={14}/></a>
                },
              }}>{msg.content.replace(/[ ]*\u2014[ ]*/g, ', ')}</Markdown> : msg.content}
            </div>
            {msg.role === 'assistant' && <PointsChart answer={msg.content}/>}
            <div className="actions">
              {msg.role === 'assistant' && (['Like','Dislike'] as const).map(name =>
                <button key={name} aria-label={name + ' message'} aria-pressed={votes[msg.id] === name}
                  onClick={() => {
                    const vote = votes[msg.id] === name ? '' : name
                    setVotes({ ...votes, [msg.id]: vote })
                    setNotice(!vote ? 'Rating removed' : temporary ? 'Rated for this session' : 'Rating saved on this device')
                  }}>{name === 'Like' ? <ThumbsUp size={16}/> : <ThumbsDown size={16}/>}</button>)}
              <button aria-label="Copy message" onClick={async () => {
                try { await navigator.clipboard.writeText(msg.content); setNotice('Copied') }
                catch { setNotice('Copy unavailable. Select the text to copy it.') }
              }}><Copy size={16}/></button>
            </div>
          </div>)}
        </div>
        {!isLoading && !error && suggestions.length>0 &&
          <div className="followups" aria-label="Suggested follow-ups">
            {suggestions.map(content =>
              <button key={content} onClick={() => void append({ role:'user', content })}>{content}</button>)}
          </div>}
        <div role="status">{isLoading && 'F1GPT is preparing a response.'}</div>
        {error && !isLoading && <div className="chat-error">
          <p role="alert">F1GPT couldn’t answer. Please try again.</p>
          <button onClick={() => void reload()}>Retry</button>
        </div>}
      </div>
      <div className="notice" aria-live="polite">{notice}</div>
      {messages.length>0 && composer}
    </section>
    <Highlights/>
    </main>
  </>
}
