(() => {
  const initialize = () => {
    const frames = document.querySelectorAll('[data-board-frame]');
    if (!frames.length) return;

    frames.forEach(frame => {
      const toggleBtn = frame.querySelector('[data-fullscreen-toggle]');
      const viewport = frame.querySelector('[data-board-viewport]');
      const board = frame.querySelector('.layout, .board, .canvas-wrap');
      if (!toggleBtn || !viewport || !board) return;

      const overlayNodes = ['#maintenancePanel', '#panel', '#tooltip']
        .map(selector => document.querySelector(selector))
        .filter(Boolean)
        .map(node => ({
          node,
          parent: node.parentNode,
          nextSibling: node.nextSibling
        }));

      let fallbackActive = false;

      const isFullscreen = () => document.fullscreenElement === frame || fallbackActive;

      const attachOverlays = () => {
        overlayNodes.forEach(({ node }) => {
          if (node.parentNode !== frame) frame.appendChild(node);
        });
      };

      const restoreOverlays = () => {
        overlayNodes.forEach(({ node, parent, nextSibling }) => {
          if (!parent) return;
          if (nextSibling && nextSibling.parentNode === parent) {
            parent.insertBefore(node, nextSibling);
          } else {
            parent.appendChild(node);
          }
        });
      };

      const updateScale = () => {
        if (!isFullscreen()) {
          board.style.removeProperty('transform');
          board.style.removeProperty('transform-origin');
          return;
        }
        board.style.transform = 'none';
        board.style.transformOrigin = 'center center';
        const naturalWidth = board.offsetWidth;
        const naturalHeight = board.offsetHeight;
        if (!naturalWidth || !naturalHeight) return;

        const availableWidth = Math.max(200, viewport.clientWidth - 20);
        const availableHeight = Math.max(200, viewport.clientHeight - 20);
        const scale = Math.min(availableWidth / naturalWidth, availableHeight / naturalHeight, 2.2);
        board.style.transform = `scale(${scale})`;
      };

      const syncUi = () => {
        const active = isFullscreen();
        frame.classList.toggle('is-fullscreen', active);
        document.documentElement.classList.toggle('maintenance-board-fullscreen-open', active);
        toggleBtn.setAttribute('aria-pressed', String(active));
        toggleBtn.textContent = active ? '✕ Exit Full Screen' : '⛶ View Full Screen';
        if (active) {
          attachOverlays();
          requestAnimationFrame(updateScale);
        } else {
          board.style.removeProperty('transform');
          board.style.removeProperty('transform-origin');
          restoreOverlays();
        }
      };

      const enterFullscreen = async () => {
        if (typeof frame.requestFullscreen === 'function') {
          try {
            await frame.requestFullscreen();
            return;
          } catch {
            // Fall back to viewport-filling overlay mode if Fullscreen API is blocked
          }
        }
        fallbackActive = true;
        syncUi();
      };

      const exitFullscreen = async () => {
        if (document.fullscreenElement === frame && typeof document.exitFullscreen === 'function') {
          try {
            await document.exitFullscreen();
            return;
          } catch {
            // Ignore and clear fallback state below
          }
        }
        fallbackActive = false;
        syncUi();
      };

      toggleBtn.addEventListener('click', () => {
        if (isFullscreen()) exitFullscreen();
        else enterFullscreen();
      });

      document.addEventListener('fullscreenchange', () => {
        if (document.fullscreenElement === frame) {
          fallbackActive = false;
        }
        syncUi();
      });

      window.addEventListener('resize', () => {
        if (isFullscreen()) requestAnimationFrame(updateScale);
      });

      document.addEventListener('keydown', event => {
        if (event.key !== 'Escape') return;
        if (!fallbackActive || document.fullscreenElement === frame) return;
        const modalOpen = Boolean(document.querySelector('.modal-overlay.visible, .panel-overlay.visible'));
        if (!modalOpen) exitFullscreen();
      });
    });
  };

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', initialize, { once: true });
  } else {
    initialize();
  }
})();
