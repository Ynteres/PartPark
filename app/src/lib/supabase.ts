import { createClient } from '@supabase/supabase-js'

const url = import.meta.env.VITE_SUPABASE_URL as string | undefined
const publishableKey = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY as string | undefined

/** Adres, pod który pisze osoba bez dostępu do konta. Pokazywany na ekranach logowania. */
export const adminContact = (import.meta.env.VITE_ADMIN_CONTACT_EMAIL as string | undefined) ?? ''

export const configured = Boolean(url && publishableKey)

// Link z e-maila (zaproszenie albo odzyskanie dostępu) czytamy przed utworzeniem klienta,
// bo klient usuwa dane sesji z adresu strony zaraz po ich odczytaniu.
const hash = new URLSearchParams(window.location.hash.replace(/^#/, ''))
const query = new URLSearchParams(window.location.search)

const linkType = hash.get('type')
/** Link zaproszenia albo odzyskania dostępu: po nim użytkownik ustawia hasło. */
export const cameFromPasswordLink = linkType === 'invite' || linkType === 'recovery'
/** Link wygasł, został już użyty albo jest błędny. */
export const linkFailed = hash.has('error') || query.has('error')

const tokenHash = query.get('token_hash')
const tokenType = query.get('type')
/** Wariant linku z własnego szablonu wiadomości: potwierdzenie dopiero po kliknięciu przycisku. */
export const tokenLink: { tokenHash: string; type: 'invite' | 'recovery' } | null =
  tokenHash && (tokenType === 'invite' || tokenType === 'recovery') ? { tokenHash, type: tokenType } : null

if (linkFailed) {
  window.history.replaceState(null, '', window.location.pathname)
}

export const supabase = createClient(url ?? 'http://localhost', publishableKey ?? 'brak-klucza', {
  auth: {
    // Sesja żyje tylko w tej karcie przeglądarki i znika po jej zamknięciu.
    storage: window.sessionStorage,
    persistSession: true,
    autoRefreshToken: true,
    detectSessionInUrl: true,
  },
})
