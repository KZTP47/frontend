import { useEffect, useState } from 'react'
import { useAuth0 } from '@auth0/auth0-react'

// Docker Compose kör samma image som klustret men använder de lokala tjänsterna.
const localCompose = import.meta.env.PROD && window.location.origin === 'http://localhost:5173'
const RESOURCE_API = localCompose ? 'http://localhost:8081' : import.meta.env.VITE_RESOURCE_API || 'http://localhost:8081'
const BOOKING_API = localCompose ? 'http://localhost:8082' : import.meta.env.VITE_BOOKING_API || 'http://localhost:8082'
const ROLE_CLAIM = 'https://bokningsportalen.local/role'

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

// Här bestämmer vi var de fyra rummen ligger på planritningen.
const rooms = [
  { id: 1, left: '1.5%', top: '3%', width: '14.5%', height: '32%' },
  { id: 2, left: '70%', top: '3%', width: '28.5%', height: '37%' },
  { id: 3, left: '85%', top: '42%', width: '13.5%', height: '21%' },
  { id: 4, left: '76%', top: '65%', width: '22.5%', height: '32%' },
]

// Här kopplar vi numret på kartan till rätt id i databasen.
const resourceIdByRoomNumber: Record<number, string> = {
  1: '1',      // Mötesrum Norr
  2: 'room-2', // Mötesrum Söder
  3: 'room-3', // Mötesrum Öster
  4: 'room-4', // Mötesrum Väster
}

export default function App() {
  const { isLoading, isAuthenticated, user, loginWithRedirect, logout, getAccessTokenSilently } = useAuth0()
  const role = (user?.[ROLE_CLAIM] as string | undefined) || 'member'
  const [resources, setResources] = useState<Resource[]>([])
  // En egen lista i minnet för bokningarna som hämtas från Python.
  const [bookings, setBookings] = useState<Booking[]>([])
  const [error, setError] = useState('')
  // Här kommer vi ihåg vilket rum användaren har klickat på.
  const [selectedRoom, setSelectedRoom] = useState<number | null>(null)
  // Här kommer vi ihåg datumet och tiderna användaren väljer.
  const [bookingDate, setBookingDate] = useState('')
  const [startTime, setStartTime] = useState('')
  const [endTime, setEndTime] = useState('')

  // Vi kontrollerar att sluttiden är efter starttiden.
  const invalidTime = startTime !== '' && endTime !== '' && endTime <= startTime


  const visibleResources = resources.filter((resource) => {
    if (!resource.active) {
      return false
    }

    // Om vi inte har valt ett rum visar vi alla aktiva resurser.
    if (selectedRoom === null) {
      return true
    }

    const selectedResourceId = resourceIdByRoomNumber[selectedRoom]

    return resource.type === 'room' && resource.id === selectedResourceId
  })

  /*
  En hjälpfunktion som bygger ihop headers (vårt pass "Bearer ..." + att vi skickar JSON)
  så vi slipper skriva om samma rad i varje fetch-anrop.
  */
  const authHeaders = async (): Promise<Record<string, string>> => {
    const token = await getAccessTokenSilently()
    return { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' }
  }

  /*
  här hämtar både resurser (från Go) och bokningar (från Python) samtidigt med Promise.all.

  Om någon av servrarna nekar åtkomst (t.ex. 401) töms listorna och ett felmeddelande visas.
  */
  const loadData = async () => {
    setError('')
    const headers = await authHeaders()
    const [rRes, bRes] = await Promise.all([
      fetch(`${RESOURCE_API}/resources`, { headers }),
      fetch(`${BOOKING_API}/bookings`, { headers }),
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

  // Kör loadData automatiskt så fort du loggar in med Auth0.
  useEffect(() => {
    if (!isAuthenticated) return
    loadData().catch(() => setError('Kunde inte nå Go (8081) eller Python (8082)'))
  }, [isAuthenticated])

  /*
  Detta körs när man klickar på knappen "Boka" bredvid en resurs.
  Skickar resursens ID och användarens valda tider till Python.
  */
  const bookResource = async (resourceId: string) => {
    // Vi kombinerar valt datum med starttid och sluttid.
    const start = new Date(`${bookingDate}T${startTime}`).toISOString()
    const end = new Date(`${bookingDate}T${endTime}`).toISOString()
    const res = await fetch(`${BOOKING_API}/bookings`, {
      method: 'POST',
      headers: await authHeaders(),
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
      headers: await authHeaders(),
    })
    if (!res.ok) {
      setError(`Kunde inte avboka (HTTP ${res.status})`)
      return
    }
    loadData()
  }

  // Här letar vi i alla resurser. (så att det valda rummet på kartan inte påverkar listan)
  function getResourceName(resourceId: string) {
    const bookedResource = resources.find(resource => resource.id === resourceId)

    if (!bookedResource) {
      return `Resurs ${resourceId}`
    }

    for (const room of rooms) {
      if (resourceIdByRoomNumber[room.id] === resourceId) {
        return `${bookedResource.name} (rum ${room.id})`
      }
    }

    return bookedResource.name
  }


  // Här bestämmer vi hur datum och klockslag ska visas på svenska.
  const dateFormat = new Intl.DateTimeFormat('sv-SE', { dateStyle: 'long' })
  const timeFormat = new Intl.DateTimeFormat('sv-SE', { timeStyle: 'short' })

  function formatBookingTime(booking: Booking) {
    const start = new Date(booking.start_time)
    const end = new Date(booking.end_time)

    const startDate = dateFormat.format(start)
    const endDate = dateFormat.format(end)

    const fromTime = timeFormat.format(start)
    const untilTime = timeFormat.format(end)

    // Här kollar vi om bokningen börjar och slutar samma dag.
    if (startDate === endDate) {
      return `${startDate} kl. ${fromTime} till ${untilTime}`
    }

    return `${startDate} kl. ${fromTime} till ${endDate} kl. ${untilTime}`
  }



  if (isLoading) return <p style={{ padding: 40, fontFamily: 'sans-serif' }}>Laddar...</p>

  return (
    <div style={{ maxWidth: 800, margin: '40px auto', fontFamily: 'sans-serif', padding: '0 16px' }}>
      <h1>Bokningsportalen</h1>

      {!isAuthenticated ? (
        <button onClick={() => loginWithRedirect()}>Logga in med Auth0</button>
      ) : (
        <>
          <p>
            Inloggad som: <strong>{user?.email}</strong> (roll: <code>{role}</code>){' '}
            <button onClick={() => logout({ logoutParams: { returnTo: window.location.origin } })}>
              Logga ut
            </button>
          </p>

          {error && <p style={{ color: 'salmon' }}>{error}</p>}

          {/* Här visar vi kontorets planritning */}
          <figure style={{ margin: '24px 0' }}>
            <div style={{ position: 'relative' }}>
              <img
                src="/kontor.png"
                alt="Planritning över kontoret med mötesrum och arbetsplatser"
                width={1500}
                height={827}
                style={{ display: 'block', width: '100%', height: 'auto' }}
              />

              {/* Vi skapar en klickbar knapp för varje rum */}
              {rooms.map(({ id, ...area }) => (
                <button
                  key={id}
                  type="button"
                  aria-label={`Rum ${id}`}
                  aria-pressed={selectedRoom === id}
                  onClick={() => setSelectedRoom(id)}
                  style={{
                    position: 'absolute',
                    ...area,
                    cursor: 'pointer',
                    background: 'transparent',
                    padding: 0,
                    border: selectedRoom === id ? '3px solid #1748ad' : 'none',
                  }}
                >
                  <span style={{ background: '#172033', color: 'white', padding: '4px 8px' }}>
                    {id}
                  </span>
                </button>
              ))}
            </div>

            {/* Här visar vi vilket rum användaren har valt */}
            <p role="status">
              {selectedRoom === null
                ? 'Välj ett rum på kartan'
                : `Du har valt rum ${selectedRoom}`}
            </p>

            {/* Vi anger vem som skapat bilden och vilken licens den har */}
            <figcaption style={{ fontSize: '14px', marginTop: '8px' }}>
              <a href="https://www.conceptdraw.com/samples/building-plans-office-layout">
                Office Layout Plan Example
              </a>{' '}
              © CS Odessa. Oförändrad bild.{' '}
              <a href="https://creativecommons.org/licenses/by-nc-nd/3.0/">
                CC BY-NC-ND 3.0
              </a>
            </figcaption>
          </figure>

          {/* Här väljer användaren datum och tid för bokningen */}
          <fieldset style={{ display: 'grid', gap: 8 }}>
            <legend>Välj datum och tid</legend>

            <label>
              Datum{' '}
              <input
                type="date"
                value={bookingDate}
                onChange={e => setBookingDate(e.target.value)}
              />
            </label>

            <label>
              Starttid{' '}
              <input
                type="time"
                value={startTime}
                onChange={e => setStartTime(e.target.value)}
              />
            </label>

            <label>
              Sluttid{' '}
              <input
                type="time"
                value={endTime}
                onChange={e => setEndTime(e.target.value)}
              />
            </label>

            {invalidTime && (
              <p role="alert">Sluttiden måste vara efter starttiden.</p>
            )}
          </fieldset>

          <h2>Bokningsbara resurser (från Go)</h2>

          {selectedRoom !== null && visibleResources.length === 0 && (
            <p role="status">Det valda rummet går inte att boka just nu.</p>
          )}

          <ul>
            {visibleResources.map((resource) => (
              <li key={resource.id} style={{ marginBottom: 8 }}>

                {/* Här bokar vi rummet med samma ID som det har i databasen */}
                <button
                  type="button"
                  disabled={!bookingDate || !startTime || !endTime || invalidTime}
                  onClick={() => bookResource(resource.id)}
                >
                  Boka {resource.name}
                </button>{' '}

                {resource.description}
              </li>
            ))}
          </ul>

          {selectedRoom !== null && (
            <button type="button" onClick={() => setSelectedRoom(null)}>
              Visa alla resurser
            </button>
          )}

          {/* Här visar vi alla bokningar. (bara aktiva bokningar går att avboka) */}
          <h2>Bokningar (från Python)</h2>
          {bookings.length === 0 ? (
            <p>Inga bokningar synliga för denna användare.</p>
          ) : (
            <ul style={{ textAlign: 'left', overflowWrap: 'anywhere' }}>
              {bookings.map((booking) => (
                <li key={booking.id} style={{ marginBottom: 20 }}>

                  <strong>{getResourceName(booking.resource_id)}</strong>

                  <div>{formatBookingTime(booking)}</div>

                  <div>Bokning #{booking.id} av {booking.owner_label}</div>

                  {/* Här visar vi om bokningen redan är avbokad */}
                  {booking.status === 'cancelled' && (
                    <div>Avbokad</div>
                  )}

                  {/* Vi visar bara avbokningsknappen för aktiva bokningar */}
                  {booking.status === 'active' && (
                    <div>
                      Aktiv
                      <button
                        type="button"
                        style={{ marginLeft: 12 }}
                        onClick={() => cancelBooking(booking.id)}
                      >
                        Avboka bokning #{booking.id}
                      </button>
                    </div>
                  )}

                </li>
              ))}
            </ul>
          )}
        </>
      )}
    </div>
  )
}