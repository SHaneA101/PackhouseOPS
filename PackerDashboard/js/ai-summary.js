async function generateSummary(section) {
  const button = section.querySelector('[data-ai-summary-button]');
  const status = section.querySelector('[data-ai-summary-status]');
  const output = section.querySelector('[data-ai-summary-output]');
  let completed = false;

  button.disabled = true;
  status.textContent = 'Loading production totals…';
  output.textContent = '';

  try {
    const supabase = window.packhouseSupabase;
    if (!supabase) throw new Error('Sign-in is not ready. Please reload the page and try again.');
    const { data: { session }, error: sessionError } = await supabase.auth.getSession();
    if (sessionError) throw new Error(`Could not verify your sign-in: ${sessionError.message}`);
    if (!session?.access_token) throw new Error('Sign in to generate an AI production summary.');

    const response = await fetch('/api/packer-dashboard/summary', {
      method: 'POST',
      cache: 'no-store',
      headers: { Authorization: `Bearer ${session.access_token}` }
    });
    if (!response.ok) {
      const data = await response.json();
      throw new Error(data.error || 'Could not generate the AI summary.');
    }
    if (!response.body) throw new Error('Your browser does not support streamed summaries.');

    status.textContent = 'Generating summary…';
    const reader = response.body.getReader();
    const decoder = new TextDecoder();
    let buffer = '';
    let dateRange;
    const handleEvent = event => {
      const dataLine = event.split('\n').find(line => line.startsWith('data: '));
      if (!dataLine) return;

      const data = JSON.parse(dataLine.slice(6));
      if (data.type === 'chunk') {
        output.textContent += data.text;
      } else if (data.type === 'replace') {
        output.textContent = data.text;
      } else if (data.type === 'done') {
        if (!data.from || !data.to || !output.textContent.trim()) {
          throw new Error('The summary service returned an incomplete response.');
        }
        dateRange = `${data.from} to ${data.to}`;
        completed = true;
      } else if (data.type === 'error') {
        throw new Error(data.error || 'Could not generate the AI summary.');
      }
    };

    while (true) {
      const { value, done } = await reader.read();
      buffer += decoder.decode(value, { stream: !done });
      const events = buffer.split('\n\n');
      buffer = events.pop();
      events.forEach(handleEvent);
      if (done) break;
    }
    if (!completed) throw new Error('The summary stream ended before it was complete.');
    status.textContent = `Summary generated for ${dateRange}.`;
  } catch (error) {
    console.error('AI production summary failed:', error);
    if (!completed) output.textContent = '';
    const message = error instanceof Error ? error.message : String(error);
    status.textContent = `Could not generate a summary: ${message}`;
  } finally {
    button.disabled = false;
  }
}

document.querySelectorAll('[data-ai-summary]').forEach(section => {
  section.querySelector('[data-ai-summary-button]')
    .addEventListener('click', () => generateSummary(section));
});
