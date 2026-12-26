import { useEffect, useState } from 'react'

// Adresserna till våra två backend-API:er (dvs vi har Go på 8081 och Python på 8082).
const RESOURCE_API = import.meta.env.VITE_RESOURCE_API || 'http://localhost:8081'
const BOOKING_API = import.meta.env.VITE_BOOKING_API || 'http://localhost:8082'

// Detta e mallen för en resurs från Go-tjänsten.
type Resource = {
  id: string
  name: string
  type: string
  description: string
  active: boolean
}

// här har vi mallen för en bokning som kommer tillbaka från Python-tjänsten.
type Booking = {
  id: number
  resource_id: string
  owner_id: string
  owner_label: string
  start_time: string
  end_time: string
  status: string
}

export default function App() {
  const [token, setToken] = useState('dev-member-1')
  const [resources, setResources] = useState<Resource[]>([])
  // En egen lista i minnet för bokningarna som hämtas från Python.
  const [bookings, setBookings] = useState<Booking[]>([])
  const [error, setError] = useState('')

  /*
  En hjälpfunktion som bygger ihop headers (vårt pass "Bearer ..." + att vi skickar JSON)
  så vi slipper skriva om samma rad i varje fetch-anrop.
  */
  const authHeaders = (): Record<string, string> =>
    token ? { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' } : { 'Content-Type': 'application/json' }

  /*
  här hämtar både resurser (från Go) och bokningar (från Python) samtidigt med Promise.all.
  
  Om någon av servrarna nekar åtkomst (t.ex. 401) töms listorna och ett felmeddelande visas.
  */
  const loadData = async () => {
    setError('')
    const [rRes, bRes] = await Promise.all([
      fetch(`${RESOURCE_API}/resources`, { headers: authHeaders() }),
      fetch(`${BOOKING_API}/bookings`, { headers: authHeaders() }),
    ])
    if (!rRes.ok || !bRes.ok) {
      setResources([])
      setBookings([])
      setError(`Åtkomst nekad eller fel (Go: ${rRes.status}, Python: ${bRes.status})`)
      return
    }
    setResources(await rRes.json())
    setBookings(await bRes.json())
  }

  // Kör loadData automatiskt vid start och varje gång du byter användare i rullgardinen.
  useEffect(() => {
    loadData().catch(() => setError('Kunde inte nå Go (8081) eller Python (8082)'))
  }, [token])

  /*
  Detta körs när man klickar på knappen "Boka" bredvid en resurs.
  Skickar ett POST-anrop till Python-tjänsten (1 timme framåt i tiden) och laddar sedan om listan.
  */
  const bookResource = async (resourceId: string) => {
    const start = new Date(Date.now() + 3600_000).toISOString()
    const end = new Date(Date.now() + 7200_000).toISOString()
    const res = await fetch(`${BOOKING_API}/bookings`, {
      method: 'POST',
      headers: authHeaders(),
      body: JSON.stringify({ resource_id: resourceId, start_time: start, end_time: end }),
    })
    if (!res.ok) {
      setError(`Kunde inte boka (HTTP ${res.status})`)
      return
    }
    loadData()
  }

  /*
  Det hör körs när man klickar på "Avboka" bredvid en bokning.
  Skickar ett DELETE-anrop till Python-tjänsten och laddar om listan så den försvinner från skärmen.
  */
  const cancelBooking = async (bookingId: number) => {
    const res = await fetch(`${BOOKING_API}/bookings/${bookingId}`, {
      method: 'DELETE',
      headers: authHeaders(),
    })
    if (!res.ok) {
      setError(`Kunde inte avboka (HTTP ${res.status})`)
      return
    }
    loadData()
  }

  return (
    <div style={{ maxWidth: 800, margin: '40px auto', fontFamily: 'sans-serif', padding: '0 16px' }}>
      <h1>Bokningsportalen</h1>

      <label>
        Inloggad som (test):{' '}
        <select value={token} onChange={(e) => setToken(e.target.value)}>
          <option value="dev-member-1">Medlem 1 (member)</option>
          <option value="dev-member-2">Medlem 2 (member)</option>
          <option value="dev-admin">Personal (admin)</option>
          <option value="">Ej inloggad</option>
        </select>
      </label>

      {error && <p style={{ color: 'salmon' }}>{error}</p>}

      <h2>Bokningsbara resurser (från Go)</h2>
      <ul>
        {resources.map((r) => (
          <li key={r.id} style={{ marginBottom: 8 }}>
            <strong>{r.name}</strong> ({r.type}) - {r.description}{' '}
            {/* en knapp som anropar bookResource med resursens ID */}
            <button onClick={() => bookResource(r.id)}>Boka</button>
          </li>
        ))}
      </ul>

      {/* det här är en sektion som visar bokningarna från Python med en Avboka-knapp på varje rad */}
      <h2>Bokningar (från Python)</h2>
      {bookings.length === 0 ? (
        <p>Inga bokningar synliga för denna användare.</p>
      ) : (
        <ul>
          {bookings.map((b) => (
            <li key={b.id} style={{ marginBottom: 8 }}>
              Bokning #{b.id} (Resurs {b.resource_id}, ägare: {b.owner_label}){' '}
              <button onClick={() => cancelBooking(b.id)}>Avboka</button>
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}