import { supabase } from './supabase'

export type Screen = 'login' | 'confirm-link' | 'set-password' | 'mfa-challenge' | 'mfa-enroll' | 'home'

export const MIN_PASSWORD_LENGTH = 12
/** Po tylu milisekundach bez aktywności aplikacja wylogowuje użytkownika. */
export const INACTIVITY_MS = 30 * 60 * 1000

const PENDING_PASSWORD = 'partpark.ustaw-haslo'

/** Znacznik „użytkownik przyszedł z linku i musi ustawić hasło”. Przeżywa odświeżenie strony. */
export const pendingPassword = {
  get: () => window.sessionStorage.getItem(PENDING_PASSWORD) === '1',
  set: () => window.sessionStorage.setItem(PENDING_PASSWORD, '1'),
  clear: () => window.sessionStorage.removeItem(PENDING_PASSWORD),
}

export const MSG = {
  invalidCredentials: 'Nieprawidłowy e-mail lub hasło.',
  invalidCode: 'Kod jest nieprawidłowy albo wygasł. Wpisz aktualny kod z aplikacji.',
  tooManyAttempts: 'Zbyt wiele prób. Spróbuj ponownie za kilka minut.',
  connection: 'Nie udało się połączyć. Sprawdź internet i spróbuj ponownie.',
  sessionExpired: 'Sesja wygasła. Zaloguj się ponownie.',
  linkFailed: 'Link wygasł albo został już użyty. Poproś administratora PartPark o nowy.',
  weakPassword: `Hasło jest za słabe. Użyj co najmniej ${MIN_PASSWORD_LENGTH} znaków i hasła, którego nie używasz nigdzie indziej.`,
  passwordMismatch: 'Hasła w obu polach muszą być takie same.',
  passwordNotSaved: 'Nie udało się zapisać hasła. Spróbuj ponownie.',
  enrollFailed: 'Nie udało się przygotować kodu QR. Odśwież stronę i spróbuj ponownie.',
  dataFailed: 'Nie udało się wczytać danych. Odśwież stronę albo spróbuj później.',
  publishFailed: 'Nie udało się opublikować. Odśwież stronę i spróbuj ponownie.',
  roleNotSaved: 'Nie udało się zapisać roli. Odśwież stronę i spróbuj ponownie.',
} as const

type AuthLikeError = { name?: string; status?: number; code?: string } | null

const isRateLimited = (e: AuthLikeError) => e?.status === 429
const isConnection = (e: AuthLikeError) =>
  e?.name === 'AuthRetryableFetchError' || e?.status === 0 || (e?.status ?? 0) >= 500

/**
 * Komunikat po nieudanym logowaniu. Każdy błąd poza limitem prób i brakiem połączenia daje ten sam tekst,
 * żeby ekran nie zdradzał, czy konto istnieje.
 */
export function signInMessage(e: AuthLikeError): string {
  if (isRateLimited(e)) return MSG.tooManyAttempts
  if (isConnection(e)) return MSG.connection
  return MSG.invalidCredentials
}

export function codeMessage(e: AuthLikeError): string {
  if (isRateLimited(e)) return MSG.tooManyAttempts
  if (isConnection(e)) return MSG.connection
  return MSG.invalidCode
}

export function passwordMessage(e: AuthLikeError): string {
  if (isRateLimited(e)) return MSG.tooManyAttempts
  if (isConnection(e)) return MSG.connection
  if (e?.code === 'weak_password' || e?.name === 'AuthWeakPasswordError') return MSG.weakPassword
  return MSG.passwordNotSaved
}

/** Który ekran pokazać przy obecnym stanie sesji. Dane konta są dostępne dopiero na ekranie „home”. */
export async function nextScreen(): Promise<Screen> {
  const { data: sessionData } = await supabase.auth.getSession()
  if (!sessionData.session) return 'login'

  const { data: aal, error } = await supabase.auth.mfa.getAuthenticatorAssuranceLevel()
  if (error || !aal) return 'login'

  const hasFactor = aal.nextLevel === 'aal2'
  const verified = aal.currentLevel === 'aal2'
  if (hasFactor && !verified) return 'mfa-challenge'
  if (pendingPassword.get()) return 'set-password'
  if (!verified) return 'mfa-enroll'
  return 'home'
}

/** Kończy sesję w tej przeglądarce i unieważnia jej token odświeżania. */
export async function signOut(): Promise<void> {
  pendingPassword.clear()
  await supabase.auth.signOut({ scope: 'local' })
}

/** Potwierdza kod z aplikacji uwierzytelniającej dla danego składnika. Zwraca błąd albo null. */
export async function verifyCode(factorId: string, code: string): Promise<AuthLikeError> {
  const challenge = await supabase.auth.mfa.challenge({ factorId })
  if (challenge.error) return challenge.error
  const verify = await supabase.auth.mfa.verify({ factorId, challengeId: challenge.data.id, code })
  return verify.error
}

export const cleanCode = (value: string) => value.replace(/\D/g, '').slice(0, 6)
