const officialResults = 'https://www.formula1.com/en/results'
const silverstone = 'https://www.formula1.com/en/information/red-bull-ring.2DtFVI1FjkYgLVdGhbAIv0'

const answers = [
  {
    matches: /\b(fastest lap|lap record)\b/i,
    heading: 'F1 Lap Statistics',
    text: 'At the 2019 British Grand Prix, Lewis Hamilton set the fastest race lap at Silverstone in **1:27.369**.',
    source: `${officialResults}/2019/awards/fastest-laps`,
  },
  {
    matches: /\b(hamilton|lewis)\b/i,
    heading: 'Lewis Hamilton',
    text: 'Lewis Hamilton won seven F1 Drivers’ Championships through 2020. He won his first with McLaren in 2008 and six more with Mercedes in 2014, 2015, and 2017–2020.',
    source: 'https://www.formula1.com/en/information/drivers-hall-of-fame-lewis-hamilton.6TbSwzJA2miTUwtnXUHkjk',
  },
  {
    matches: /\b(verstappen|max)\b/i,
    heading: 'Max Verstappen',
    text: 'Max Verstappen won four consecutive F1 Drivers’ Championships from 2021 through 2024.',
    source: 'https://www.formula1.com/en/latest/article/the-beginners-guide-to-the-f1-drivers-championship.53MjXJzTDxQnfxfoCLnxNZ',
  },
  {
    matches: /\b(drs|technical|rules?|regulations?)\b/i,
    heading: 'F1 Technical Information',
    text: 'In 2024, DRS let a driver open a rear-wing flap in designated zones to reduce drag. During a race, a driver generally had to be less than one second behind the car ahead at the detection point.',
    source: 'https://www.formula1.com/en/latest/article/f1-glossary-a-e.1MFONigMlQSbSQtpP7YCy2.1MFONigMlQSbSQtpP7YCy2',
  },
  {
    matches: /\b(constructors?|teams?|fastest car)\b/i,
    heading: 'F1 Teams & Performance',
    text: 'Red Bull Racing won the 2023 Constructors’ Championship. Mercedes finished second and Ferrari finished third.',
    source: `${officialResults}/2023/team`,
  },
  {
    matches: /\b(1950|races?|calendar|schedule|circuits?|silverstone)\b/i,
    heading: 'F1 Race Information',
    text: 'Silverstone hosted the first round of the Formula 1 World Championship on May 13, 1950. Giuseppe Farina won the race for Alfa Romeo.',
    source: silverstone,
  },
  {
    matches: /\b(champions?(?:hips?)?|standings|points)\b/i,
    heading: 'F1 Championships',
    text: 'Max Verstappen won the 2023 Drivers’ Championship with 575 points for Red Bull Racing. Sergio Pérez finished second and Lewis Hamilton finished third.',
    source: `${officialResults}/2023/drivers`,
  },
]

export function getF1DemoAnswer(question: string): string {
  const answer = answers.find(entry => entry.matches.test(question)) ?? {
    heading: 'Formula 1 History',
    text: 'The Formula 1 World Championship began in 1950. Giuseppe Farina won the opening race at Silverstone and went on to win that season’s drivers’ title.',
    source: silverstone,
  }
  return `**${answer.heading}**\n\n${answer.text}\n\n**Source**\n\n<${answer.source}>`
}
