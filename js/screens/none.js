/** Stands for the screens that need a server: setup and waiting for access. */
import { useEffect } from '../../vendor/preact-hooks.js';
import { go } from '../router.js';

export function SetupScreen() {
  useEffect(() => go('/chat', { replace: true }), []);
  return null;
}
export const WaitingScreen = SetupScreen;
