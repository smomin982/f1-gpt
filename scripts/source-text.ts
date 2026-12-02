export function extractSourceText(): string {
  const root = document.querySelector('main, [role="main"]') ?? document.querySelector('article') ?? document.body
  const content = root.cloneNode(true) as HTMLElement

  content.querySelectorAll(
    'nav, aside, footer, script, style, noscript, template, form, iframe, svg, [hidden], [aria-hidden="true"], [role="navigation"], .mw-editsection, .reference, .reflist',
  ).forEach(element => element.remove())

  content.querySelectorAll('h1, h2, h3, h4, p, li, blockquote, tr, section, br').forEach(element => {
    element.after('\n')
  })
  content.querySelectorAll('td, th').forEach(element => element.after(' '))

  return (content.textContent ?? '')
    .replace(/[^\S\n]+/g, ' ')
    .replace(/ *\n */g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim()
}
