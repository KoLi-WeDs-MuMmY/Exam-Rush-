import { useEffect, useRef } from 'react';

/**
 * Mobile hardware / gesture back handling.
 *
 * Browsers and installed PWAs pop the history entry on back. Without a guard
 * entry, the first back press closes the app. This hook keeps one guard entry
 * on the stack so every press is delivered as a `popstate` event first, and the
 * screen decides what "back" means:
 *
 * - return `true`  -> back was used inside the app, keep guarding
 * - return `false` -> let the browser/OS handle it (leave the app)
 */
export function useHardwareBack(onBack: () => boolean, enabled = true): void {
  const handlerRef = useRef(onBack);
  handlerRef.current = onBack;

  useEffect(() => {
    if (!enabled || typeof window === 'undefined') return;

    let guardLive = false;

    const armGuard = () => {
      if (guardLive) return;
      guardLive = true;
      try {
        window.history.pushState({ __c10BackGuard: Date.now() }, '');
      } catch {
        guardLive = false;
      }
    };

    const onPopState = () => {
      guardLive = false;
      const handled = handlerRef.current();
      if (handled) armGuard();
    };

    armGuard();
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, [enabled]);
}
