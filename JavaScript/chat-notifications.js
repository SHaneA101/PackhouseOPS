(() => {
  const thread = 'Packhouse Manager';
  const storageKey = 'packhouseChatLastSeen';
  let currentUserName = '';
  let lastSeen = localStorage.getItem(storageKey) || '';

  const ensureUi = () => {
    if (document.getElementById('packhouseChatNotification')) return;
    const notification = document.createElement('button');
    notification.id = 'packhouseChatNotification';
    notification.type = 'button';
    notification.textContent = 'New message from Packhouse Manager';
    Object.assign(notification.style, {
      display: 'none', position: 'fixed', right: '18px', bottom: '18px', zIndex: '1100',
      background: '#075985', border: '1px solid #00f2ff', borderRadius: '8px',
      color: '#fff', padding: '11px 14px', cursor: 'pointer', font: 'inherit',
      boxShadow: '0 10px 24px #0008'
    });
    notification.addEventListener('click', () => {
      localStorage.setItem(storageKey, notification.dataset.latest || lastSeen);
      notification.style.display = 'none';
      location.href = 'reports.html';
    });
    document.body.appendChild(notification);
  };

  const markSeen = (messages) => {
    const latest = messages?.[messages.length - 1];
    if (latest?.createdAt) {
      lastSeen = latest.createdAt;
      localStorage.setItem(storageKey, lastSeen);
    }
  };

  const checkMessages = async () => {
    try {
      const response = await fetch(`/api/chat/messages?thread=${encodeURIComponent(thread)}`, { cache: 'no-store' });
      if (!response.ok) return;
      const data = await response.json();
      const messages = Array.isArray(data.messages) ? data.messages : [];
      if (!messages.length) return;
      const newest = messages[messages.length - 1];

      if (!lastSeen) {
        markSeen(messages);
        return;
      }

      const newMessages = messages.filter(message =>
        message.createdAt > lastSeen && message.name !== currentUserName
      );
      if (newMessages.length) {
        const notification = document.getElementById('packhouseChatNotification');
        if (notification) {
          notification.dataset.latest = newest.createdAt;
          notification.textContent = newMessages.length === 1
            ? 'New message from Packhouse Manager'
            : `${newMessages.length} new messages from Packhouse Manager`;
          notification.style.display = 'block';
        }
      }
    } catch (error) {
      // Chat notifications are optional and should never interrupt the page.
    }
  };

  const start = async () => {
    ensureUi();
    try {
      const supabase = await window.packhouseSupabaseReady;
      const { data: { user } } = await supabase.auth.getUser();
      const metadata = user?.user_metadata || {};
      currentUserName = [metadata.first_name, metadata.last_name].filter(Boolean).join(' ').trim() || user?.email || '';
    } catch (error) {
      // Continue without a user name fallback.
    }
    checkMessages();
    window.setInterval(checkMessages, 15000);
  };

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start, { once: true });
  else start();
  window.packhouseMarkChatSeen = markSeen;
})();
