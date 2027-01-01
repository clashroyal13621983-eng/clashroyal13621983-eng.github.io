import { auth } from '../firebase';

/**
 * Sends a fetch request to protected backend routes (/api/*) with the
 * currently signed-in user's Firebase ID token as a Bearer header.
 */
export async function authenticatedFetch(
  input: string,
  init: RequestInit = {}
): Promise<Response> {
  const user = auth.currentUser;
  if (!user) {
    throw new Error('لطفاً ابتدا با حساب گوگل وارد شوید.');
  }

  const token = await user.getIdToken();
  const headers = new Headers(init.headers);
  headers.set('Authorization', `Bearer ${token}`);
  if (init.body && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json');
  }

  return fetch(input, {
    ...init,
    headers,
  });
}
