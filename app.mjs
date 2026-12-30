const clear = document.querySelector('#clear')
const input = document.querySelector('#domain')
const form = document.querySelector('form')
const online = document.querySelectorAll('[data-check=domain], [data-check=ip]')

function browserReport() {
  return [
    ['Language', navigator.language],
    ['Time zone', Intl.DateTimeFormat().resolvedOptions().timeZone || 'Unavailable'],
    ['Screen', `${screen.width} × ${screen.height} CSS px`],
    ['Viewport', `${innerWidth} × ${innerHeight} CSS px`],
    ['Pixel ratio', devicePixelRatio],
    ['Touch points', navigator.maxTouchPoints ?? 'Unavailable'],
    ['Color scheme', matchMedia('(prefers-color-scheme: dark)').matches ? 'Dark' : 'Light'],
    ['User agent', navigator.userAgent],
  ]
}

async function run(button) {
  const check = button.dataset.check
  const output = button.closest('section').querySelector('[role=status]')
  const controls = button.matches('[data-check=domain], [data-check=ip]') ? online : [button]
  output.textContent = 'Checking…'
  for (const control of controls) control.disabled = true
  if (check === 'domain') input.readOnly = true
  clear.disabled = true
  try {
    let rows
    if (check === 'browser') {
      rows = browserReport()
    } else {
      const response = await fetch('/' + check, {
        method: 'POST',
        credentials: 'omit',
        headers: { 'X-Inspector': 'local' },
        body: check === 'domain' ? input.value : null,
        signal: AbortSignal.timeout(10000),
      })
      rows = await response.json()
      if (!response.ok) {
        output.textContent = rows.error
        return
      }
    }
    const list = document.createElement('dl')
    for (const [label, value] of rows) {
      const term = document.createElement('dt')
      term.textContent = label
      const detail = document.createElement('dd')
      detail.textContent = value
      list.append(term, detail)
    }
    output.replaceChildren(list)
  } catch {
    output.textContent = 'Check that the inspector is still running and try again.'
  } finally {
    for (const control of controls) control.disabled = false
    if (check === 'domain') input.readOnly = false
    clear.hidden = false
    clear.disabled = Boolean(document.querySelector('[data-check]:disabled'))
  }
}

form.addEventListener('submit', event => {
  event.preventDefault()
  if (!form.querySelector('button').disabled) run(form.querySelector('button'))
})
for (const button of document.querySelectorAll('button[type=button][data-check]')) {
  button.addEventListener('click', () => run(button))
}
clear.addEventListener('click', () => {
  document.querySelectorAll('[role=status]').forEach(output => output.replaceChildren())
  form.reset()
  clear.hidden = true
  document.querySelector('[data-check=ip]').focus()
})
