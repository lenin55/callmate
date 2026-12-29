import { AppError, badRequest } from '../../lib/errors';

export interface GoogleUserProfile {
  sub: string;
  email: string;
  name?: string;
}

export type GoogleTokenVerifier = (input: {
  idToken?: string;
  accessToken?: string;
  allowedClientIds: string[];
}) => Promise<GoogleUserProfile>;

const DEV_TOKEN_PREFIX = 'dev-google:';
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/** Tokens minted for another app must not sign anyone in here, so production needs an explicit list. */
function assertIssuedForUs(allowedClientIds: string[], ...audiences: (string | undefined)[]): void {
  if (allowedClientIds.length === 0) {
    if (process.env.NODE_ENV !== 'production') return;
    throw new AppError(503, 'GOOGLE_NOT_CONFIGURED', 'Google sign-in is not set up on this server.');
  }
  if (!audiences.some(id => id && allowedClientIds.includes(id))) {
    throw badRequest('GOOGLE_CLIENT_MISMATCH', 'Google token was not issued for this Callmate app.');
  }
}

/**
 * Verifies a Google Sign-In `idToken` or `accessToken` against Google, including that it was issued for one of
 * our client IDs. Outside production it also accepts the `dev-google:<json>` tokens of the app's local account
 * chooser. Those are unsigned, so they must never be accepted in production.
 */
export const verifyGoogleToken: GoogleTokenVerifier = async ({ idToken, accessToken, allowedClientIds }) => {
  if (idToken?.startsWith(DEV_TOKEN_PREFIX)) {
    if (process.env.NODE_ENV === 'production') {
      throw badRequest('GOOGLE_TOKEN_INVALID', 'That Google sign-in token is invalid or expired.');
    }
    let payload: { email?: string; name?: string; sub?: string };
    try {
      payload = JSON.parse(idToken.slice(DEV_TOKEN_PREFIX.length)) as { email?: string; name?: string; sub?: string };
    } catch {
      throw badRequest('GOOGLE_TOKEN_INVALID', 'Invalid dev Google sign-in token payload.');
    }
    const email = payload.email?.trim().toLowerCase() ?? '';
    if (!EMAIL_RE.test(email)) {
      throw badRequest('GOOGLE_EMAIL_UNVERIFIED', 'Enter a valid Google email address.');
    }
    const name = payload.name?.trim() || undefined;
    const sub = payload.sub?.trim() || `google-dev-${email}`;
    return { sub, email, name };
  }

  if (idToken) {
    let res: Response;
    try {
      res = await fetch(`https://oauth2.googleapis.com/tokeninfo?id_token=${encodeURIComponent(idToken)}`, {
        signal: AbortSignal.timeout(7000),
      });
    } catch {
      throw new AppError(502, 'GOOGLE_UNAVAILABLE', 'Could not reach Google to verify your sign-in. Try again.');
    }
    if (!res.ok) throw badRequest('GOOGLE_TOKEN_INVALID', 'That Google sign-in token is invalid or expired.');
    const info = (await res.json()) as {
      sub?: string;
      email?: string;
      email_verified?: string | boolean;
      name?: string;
      aud?: string;
      azp?: string;
    };
    const verified = info.email_verified === true || info.email_verified === 'true';
    if (!info.sub || !info.email || !verified) {
      throw badRequest('GOOGLE_EMAIL_UNVERIFIED', 'Your Google account must have a verified email address.');
    }
    assertIssuedForUs(allowedClientIds, info.aud, info.azp);
    return { sub: info.sub, email: info.email.toLowerCase(), name: info.name?.trim() || undefined };
  }

  if (accessToken) {
    let res: Response;
    let tokenRes: Response;
    try {
      [res, tokenRes] = await Promise.all([
        fetch('https://www.googleapis.com/oauth2/v3/userinfo', {
          headers: { Authorization: `Bearer ${accessToken}` },
          signal: AbortSignal.timeout(7000),
        }),
        // userinfo doesn't say which app the token is for; tokeninfo does.
        fetch(`https://oauth2.googleapis.com/tokeninfo?access_token=${encodeURIComponent(accessToken)}`, {
          signal: AbortSignal.timeout(7000),
        }),
      ]);
    } catch {
      throw new AppError(502, 'GOOGLE_UNAVAILABLE', 'Could not reach Google to verify your sign-in. Try again.');
    }
    if (!res.ok || !tokenRes.ok) throw badRequest('GOOGLE_TOKEN_INVALID', 'That Google access token is invalid or expired.');
    const token = (await tokenRes.json()) as { aud?: string; azp?: string };
    assertIssuedForUs(allowedClientIds, token.aud, token.azp);
    const info = (await res.json()) as {
      sub?: string;
      email?: string;
      email_verified?: boolean;
      name?: string;
    };
    if (!info.sub || !info.email || info.email_verified !== true) {
      throw badRequest('GOOGLE_EMAIL_UNVERIFIED', 'Your Google account must have a verified email address.');
    }
    return { sub: info.sub, email: info.email.toLowerCase(), name: info.name?.trim() || undefined };
  }

  throw badRequest('VALIDATION', 'Provide a Google idToken or accessToken');
};
