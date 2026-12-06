import type { ReactNode } from 'react'
import { adminContact } from './lib/supabase'

export function Brand() {
  return (
    <span className="brand">
      <svg viewBox="0 0 24 24" aria-hidden="true">
        <path d="M12 2 20.7 7v10L12 22 3.3 17V7z" />
        <circle cx="12" cy="12" r="4" />
      </svg>
      <span>
        Part<b>Park</b>
      </span>
    </span>
  )
}

/** Komunikat błędu: ma ikonę i role="alert", więc kolor nie jest jedynym sygnałem. */
export function Alert({ id, children }: { id?: string; children: ReactNode }) {
  if (!children) return null
  return (
    <p className="alert" role="alert" id={id}>
      <span className="alert-icon" aria-hidden="true">
        !
      </span>
      <span>{children}</span>
    </p>
  )
}

/** Informacja, która nie jest błędem, np. o wygaśnięciu sesji. */
export function Notice({ children }: { children: ReactNode }) {
  if (!children) return null
  return (
    <p className="notice" role="status">
      {children}
    </p>
  )
}

export function Contact() {
  return (
    <p className="contact">
      Nie możesz się zalogować? Napisz do administratora PartPark
      {adminContact ? (
        <>
          : <a href={`mailto:${adminContact}`}>{adminContact}</a>
        </>
      ) : (
        '.'
      )}
    </p>
  )
}

export type ProductRow = { id: string; code: string; name: string; producers: { name: string } | null }

/** Lista produktów na ekranach producenta i administratora. */
export function ProductList({ products, empty }: { products: ProductRow[]; empty: string }) {
  if (!products.length) return <p className="empty">{empty}</p>
  return (
    <ul className="products">
      {products.map((p) => (
        <li key={p.id}>
          <b>{p.name}</b>
          <span>{p.producers?.name}</span>
          <code>{p.code}</code>
        </li>
      ))}
    </ul>
  )
}

/** Układ ekranów przed zalogowaniem: jedna karta na środku, bez paska kroków i paska akcji. */
export function AuthLayout({ title, children }: { title: string; children: ReactNode }) {
  return (
    <main className="auth">
      <div className="auth-card">
        <Brand />
        <h1>{title}</h1>
        {children}
      </div>
      <Contact />
    </main>
  )
}
