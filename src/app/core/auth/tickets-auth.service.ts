import { Injectable, signal } from '@angular/core';

export interface TicketsUser {
  readonly id: string;
  readonly username: string;
  readonly displayName: string | null;
  readonly roles: readonly string[];
  readonly mustChangePassword?: boolean;
}

// Tickets expone el Gateway bajo su mismo dominio; así la sesión queda aislada
// por aplicación y el navegador no necesita una petición CORS para autenticar.
const authBaseUrl = '/api/v1/auth';
const accessWindowMs = 15 * 60 * 1000;
const warnBeforeMs = 60 * 1000;
const issuedKey = 'ci_access_issued_at';

@Injectable({ providedIn: 'root' })
export class TicketsAuthService {
  readonly user = signal<TicketsUser | null>(null);
  readonly sessionEnding = signal(false);
  private csrfToken: string | null = null;
  private renewal: Promise<boolean> | null = null;
  private sessionTimer: ReturnType<typeof setTimeout> | null = null;

  constructor() {
    if (typeof document === 'undefined') return;
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'visible' && this.user()) this.scheduleWarning();
    });
  }

  async login(username: string, password: string, recaptchaToken: string, totpCode?: string): Promise<string | null> {
    const response = await fetch(`${authBaseUrl}/login`, {
      method: 'POST',
      credentials: 'include',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ username, password, recaptchaToken, ...(totpCode ? { totpCode } : {}) }),
    });
    if (!response.ok) throw new Error(await loginErrorMessage(response));
    const payload = await response.json() as unknown;
    const enrollmentToken = enrollmentOf(payload);
    if (enrollmentToken) return enrollmentToken;
    const session = toSession(payload);
    this.csrfToken = session.csrfToken;
    this.user.set(session.user);
    this.markIssued();
    return null;
  }

  async changePassword(password: string): Promise<void> {
    const response = await fetch(`${authBaseUrl}/password`, {
      method: 'POST',
      credentials: 'include',
      headers: { 'Content-Type': 'application/json', ...this.csrfHeaders() },
      body: JSON.stringify({ password }),
    });
    if (!response.ok) throw new Error(await loginErrorMessage(response));
    const current = this.user();
    if (current) this.user.set({ ...current, mustChangePassword: false });
  }

  async requestPasswordRecovery(email: string): Promise<void> {
    const response = await fetch(`${authBaseUrl}/password-recovery`, {
      method: 'POST',
      credentials: 'include',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email }),
    });
    if (!response.ok) throw new Error(await loginErrorMessage(response));
  }

  async confirmPasswordRecovery(email: string, code: string, password: string): Promise<void> {
    const response = await fetch(`${authBaseUrl}/password-recovery/confirm`, {
      method: 'POST',
      credentials: 'include',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email, code, password }),
    });
    if (!response.ok) throw new Error(await loginErrorMessage(response));
  }

  async beginEnrollment(enrollmentToken: string): Promise<{ secret: string; qrSvg: string }> {
    const response = await fetch(`${authBaseUrl}/profile/totp/enroll`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ enrollmentToken }),
    });
    if (!response.ok) throw new Error(await loginErrorMessage(response));
    const payload = await response.json() as { secret?: unknown; qrSvg?: unknown };
    if (typeof payload.secret !== 'string' || typeof payload.qrSvg !== 'string') throw new Error('No se pudo preparar la autenticación.');
    return { secret: payload.secret, qrSvg: payload.qrSvg };
  }

  async finishEnrollment(enrollmentToken: string, code: string): Promise<void> {
    const response = await fetch(`${authBaseUrl}/profile/totp/enroll/confirm`, {
      method: 'POST',
      credentials: 'include',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ enrollmentToken, code }),
    });
    if (!response.ok) throw new Error(await loginErrorMessage(response));
    const session = toSession(await response.json() as unknown);
    this.csrfToken = session.csrfToken;
    this.user.set(session.user);
    this.markIssued();
  }

  async restore(): Promise<boolean> {
    const current = await this.session();
    if (current) {
      this.csrfToken = current.csrfToken;
      this.user.set(current.user);
      this.scheduleWarning();
      return true;
    }

    return this.renew();
  }

  /** Renueva la cookie de acceso. Varias llamadas a la vez comparten una sola renovación. */
  renew(): Promise<boolean> {
    this.renewal ??= this.refreshSession().finally(() => {
      this.renewal = null;
    });
    return this.renewal;
  }

  private async refreshSession(): Promise<boolean> {
    try {
      const refreshed = await fetch(`${authBaseUrl}/refresh`, { method: 'POST', credentials: 'include' });
      if (!refreshed.ok || refreshed.status === 204) return false;
      const session = toSession(await refreshed.json() as unknown);
      this.csrfToken = session.csrfToken;
      this.user.set(session.user);
      this.markIssued();
      return true;
    } catch {
      return false;
    }
  }

  private markIssued(): void {
    writeIssued(Date.now());
    this.sessionEnding.set(false);
    this.scheduleWarning();
  }

  private scheduleWarning(): void {
    if (this.sessionTimer) clearTimeout(this.sessionTimer);
    if (!this.user()) return;
    const issued = readIssued();
    const from = issued > 0 ? issued : Date.now();
    if (issued <= 0) writeIssued(from);
    const delay = Math.max(0, from + accessWindowMs - warnBeforeMs - Date.now());
    this.sessionTimer = setTimeout(() => {
      if (this.user()) this.sessionEnding.set(true);
    }, delay);
  }

  private clearSessionWatch(): void {
    if (this.sessionTimer) clearTimeout(this.sessionTimer);
    this.sessionTimer = null;
    this.sessionEnding.set(false);
    writeIssued(0);
  }

  csrfHeaders(): Readonly<Record<string, string>> {
    return this.csrfToken ? { 'X-CSRF-Token': this.csrfToken } : {};
  }

  async logout(): Promise<void> {
    try {
      await fetch(`${authBaseUrl}/logout`, { method: 'POST', credentials: 'include', headers: this.csrfToken ? { 'X-CSRF-Token': this.csrfToken } : {} });
    } finally { this.csrfToken = null; this.user.set(null); this.clearSessionWatch(); }
  }

  private async session(): Promise<{ readonly csrfToken: string; readonly user: TicketsUser } | null> {
    const response = await fetch(`${authBaseUrl}/session`, { credentials: 'include' });
    if (!response.ok || response.status === 204) return null;
    return toSession(await response.json() as unknown);
  }
}

const enrollmentOf = (value: unknown): string | null => {
  if (!value || typeof value !== 'object') return null;
  const token = (value as { enrollmentToken?: unknown }).enrollmentToken;
  return (value as { enrollmentRequired?: unknown }).enrollmentRequired === true && typeof token === 'string' ? token : null;
};

const loginErrorMessage = async (response: Response): Promise<string> => {
  try {
    const payload: unknown = await response.json();
    if (payload && typeof payload === 'object' && typeof (payload as { message?: unknown }).message === 'string') {
      return (payload as { message: string }).message;
    }
  } catch {
    /* El cuerpo no es JSON; se usa el mensaje genérico. */
  }
  return 'No pudimos iniciar sesión. Verifica tus credenciales e inténtalo nuevamente.';
};

const toSession = (value: unknown): { readonly csrfToken: string; readonly user: TicketsUser } => {
  if (!value || typeof value !== 'object') throw new Error('Respuesta de autenticación inválida.');
  const user = (value as Record<string, unknown>)['user'];
  if (!user || typeof user !== 'object') throw new Error('Respuesta de autenticación inválida.');
  const candidate = user as Record<string, unknown>;
  if (typeof candidate['id'] !== 'string' || typeof candidate['username'] !== 'string') {
    throw new Error('Respuesta de autenticación inválida.');
  }
  const profile = candidate['profile'];
  const displayName = profile && typeof profile === 'object' &&
    typeof (profile as Record<string, unknown>)['firstName'] === 'string' &&
    typeof (profile as Record<string, unknown>)['paternalLastName'] === 'string'
    ? `${(profile as Record<string, string>)['firstName']} ${(profile as Record<string, string>)['paternalLastName']}` : null;
  const csrfToken = (value as Record<string, unknown>)['csrfToken'];
  if (typeof csrfToken !== 'string') throw new Error('Respuesta de autenticación inválida.');
  const roles = uniqueStrings([
    ...stringList(candidate['roles']),
    ...stringList(candidate['applicationRoles']),
  ]);
  return {
    csrfToken,
    user: {
      id: candidate['id'],
      username: candidate['username'],
      displayName,
      roles,
      mustChangePassword: candidate['mustChangePassword'] === true,
    },
  };
};

const stringList = (value: unknown): readonly string[] =>
  Array.isArray(value) ? value.filter((item): item is string => typeof item === 'string') : [];

const uniqueStrings = (values: readonly string[]): readonly string[] => [...new Set(values)];

const readIssued = (): number => {
  try {
    const issued = Number(sessionStorage.getItem(issuedKey));
    return Number.isFinite(issued) && issued > 0 ? issued : 0;
  } catch {
    return 0;
  }
};

const writeIssued = (value: number): void => {
  try {
    if (value > 0) sessionStorage.setItem(issuedKey, String(value));
    else sessionStorage.removeItem(issuedKey);
  } catch { /* el navegador no conserva la marca de la sesión */ }
};
