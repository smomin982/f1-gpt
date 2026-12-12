const topics = {
  All: [
    'Compare Verstappen and Hamilton from 2021 to 2026',
    'When is the next Grand Prix in my time zone?',
    'How does an undercut work?',
    'Who won the 2025 Constructors’ Championship?',
  ],
  Drivers: [
    'How many races did Hamilton win in 2023?',
    'Compare Norris and Piastri in 2025',
    'How did Vettel and Ricciardo compare in 2018?',
  ],
  Teams: [
    'Who won the 2023 Constructors’ Championship?',
    'Where did Mercedes finish in the 2023 Constructors’ Championship?',
    'Show the top five constructors this season',
  ],
  Races: [
    'When are the next three races?',
    'Who finished on the podium at Monaco in 2024?',
    'Where was the first Formula 1 World Championship race held?',
  ],
  Statistics: [
    'How many podiums did Alonso score in 2023?',
    'Compare Leclerc and Sainz in 2024',
    'Who won the Drivers’ Championship in 2023?',
  ],
  Rules: [
    'How did DRS work in the 2024 F1 season?',
    'What happens during a virtual safety car?',
    'How does a grid penalty work?',
  ],
  History: [
    'How did the Formula 1 World Championship begin in 1950?',
    'Which seasons did Lewis Hamilton win the F1 title?',
    'How close was the 2008 title fight between Hamilton and Massa?',
  ],
}
export type Topic = keyof typeof topics
type Props = { topic: Topic, select: (topic: Topic) => void, ask: (text: string) => void }

export default function PromptSuggestionsRow({ topic, select, ask }: Props) {
  return <section className="starters" aria-label="Suggested questions">
    <div className="pit-row"><h2>Questions to try</h2>
      <select aria-label="Question topic" value={topic} onChange={event=>select(event.target.value as Topic)}>
        {Object.keys(topics).map(name=><option key={name} value={name}>{name==='All'?'All topics':name}</option>)}
      </select>
    </div>
    <div className="filters">
      {(Object.keys(topics) as Topic[]).map(name =>
        <button key={name} aria-pressed={topic === name} onClick={() => select(name)}><span>{name}</span></button>)}
    </div>
    <div className="questions">
      {topics[topic].map((question,i) =>
        <button key={question} aria-label={`Ask: ${question}`} onClick={() => ask(question)}>
          <span>0{i+1}</span>{question}<b aria-hidden="true">↗</b>
        </button>)}
    </div>
  </section>
}
