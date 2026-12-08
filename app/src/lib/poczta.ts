import { supabase } from './supabase'

/**
 * Sekcja „Poczta” (SPEC: M11, US10): adres biura obsługi klienta (BOK) producenta. Na ten adres wychodzą
 * zapytania ofertowe klientów. Zmienia go konto z rolą Producent, tylko dla swojego producenta; pilnuje tego baza.
 */
export type MailInfo = { name: string; bok: string | null }

export async function loadMail(producerId: string): Promise<MailInfo> {
  const { data, error } = await supabase.from('producers').select('name, bok_email').eq('id', producerId).maybeSingle()
  if (error || !data) throw error ?? new Error('Nie ma producenta.')
  const row = data as { name: string; bok_email: string | null }
  return { name: row.name, bok: row.bok_email }
}

/** Zapis adresu BOK. Gdy baza nie zmieni żadnego wiersza (brak prawa), zapis kończy się błędem. */
export async function saveMail(producerId: string, bok: string): Promise<string> {
  const { data, error } = await supabase.from('producers').update({ bok_email: bok }).eq('id', producerId).select('bok_email')
  if (error) throw error
  const rows = data as { bok_email: string | null }[]
  if (rows.length !== 1 || rows[0].bok_email !== bok) throw new Error('Adres BOK nie został zapisany.')
  return bok
}
