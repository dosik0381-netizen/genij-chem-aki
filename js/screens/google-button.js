import { useEffect, useRef, useState } from '../../vendor/preact-hooks.js';
import * as api from '../api.js';
import { html } from '../html.js';
import { refreshBoot } from '../session.js';
import { useTheme } from '../theme.js';
import { ErrorNotice } from '../ui/basics.js';

const BUTTON_MAX = 400;

/** Google's own button. It works only at the address that was registered with the Client ID. */
export function GoogleButton({ clientId }) {
  const theme = useTheme();
  const place = useRef(null);
  const [error, setError] = useState(null);
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    let alive = true;
    const signIn = async (answer) => {
      try {
        await api.signInWithGoogle(answer);
        await refreshBoot();
      } catch (problem) {
        if (alive) setError(problem);
      }
    };
    api.loadGoogleSignIn().then(
      (google) => {
        if (!alive || !place.current) return;
        google.initialize({ client_id: clientId, callback: signIn, ux_mode: 'popup' });
        place.current.replaceChildren();
        const look = { theme: theme === 'dark' ? 'filled_black' : 'outline', size: 'large', text: 'signin_with', shape: 'rectangular', logo_alignment: 'center', locale: 'ru' };
        google.renderButton(place.current, { ...look, width: Math.min(BUTTON_MAX, place.current.clientWidth) });
      },
      (problem) => alive && setError(problem),
    );
    return () => {
      alive = false;
    };
  }, [clientId, theme, attempt]);
  const retry = error?.code === 'google_script' ? () => (setError(null), setAttempt((n) => n + 1)) : null;
  return html`
    ${error ? html`<${ErrorNotice} error=${error} onRetry=${retry} />` : null}
    <div class="welcome__google" ref=${place} hidden=${error?.code === 'google_script'} />
  `;
}
