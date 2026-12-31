const status = document.querySelector('#root [role=status]')
const panel = status.parentElement

function action(label, run) {
  const button = document.createElement('button')
  button.className = 'primary'
  button.style.marginRight = '0.75rem'
  button.textContent = label
  button.onclick = run
  panel.append(button)
}

async function connect(workstation = false) {
  panel.querySelectorAll('button').forEach(button => button.remove())
  window.packhouseFruitWorkstation = workstation
  status.textContent = workstation ? 'Connecting to this workstation...' : 'Connecting to PACK OS...'
  try {
    const response = await fetch('/api/fruit-ai/capabilities', {cache:'no-store', signal:AbortSignal.timeout(10000)})
    if (!response.ok || (await response.json()).managerOnly !== true) throw Error('Gateway unavailable')
  } catch {
    if (!workstation && ['packhouse-operations.com','www.packhouse-operations.com'].includes(location.hostname)) {
      status.textContent = 'The remote training service is unavailable. On the training PC, you can connect using your signed-in session. Only continue if the Packhouse server is running on localhost:3000.'
      action('Connect to this workstation', () => connect(true))
    } else {
      status.textContent = 'Cannot connect to the training service. Check that the updated Packhouse server is running and local network access is allowed.'
    }
    action('Retry', () => connect(workstation))
    return
  }
  status.textContent = 'Opening Fruit Intelligence...'
  await import('../assets/fruit-ai/workspace.js')
}

try {
  if (await window.packhouseIsManager()) {
    await connect()
  } else {
    status.textContent = 'Fruit Intelligence is available to managers only.'
  }
} catch {
  status.textContent = 'Could not open Fruit Intelligence. Check your sign-in and connection.'
  action('Retry', () => location.reload())
}
