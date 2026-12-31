import { useEffect, useState } from 'react'

const API_URL = 'https://api.earningscall.dev/v4/live'

/** The calls to choose from: the demo call, or the ones that are live now for this API key. */
export default function EventList({ demoEvent, apiKey, onSelectEvent }) {
  const [events, setEvents] = useState(demoEvent ? [demoEvent] : [])
  const [loading, setLoading] = useState(!demoEvent)
  const [error, setError] = useState(null)

  useEffect(() => {
    if (demoEvent) return undefined
    fetchEvents()
    // Refresh events every 60 seconds
    const interval = setInterval(fetchEvents, 60000)
    return () => clearInterval(interval)
  }, [])

  const fetchEvents = async () => {
    try {
      setLoading(true)
      setError(null)
      const response = await fetch(API_URL, { headers: { 'x-api-key': apiKey } })
      const data = await response.json()

      if (!response.ok) {
        throw new Error(data.error)
      }

      setEvents(data.events)
    } catch (err) {
      console.error('Error fetching events:', err)
      setError(err.message)
    } finally {
      setLoading(false)
    }
  }

  const formatDate = (dateString) => {
    const date = new Date(dateString)
    return date.toLocaleString('en-US', {
      month: 'short',
      day: 'numeric',
      year: 'numeric',
      hour: 'numeric',
      minute: '2-digit',
      timeZoneName: 'short'
    })
  }

  if (loading && events.length === 0) {
    return (
      <div style={styles.container}>
        <div style={styles.header}>
          <h2 style={styles.title}>{demoEvent ? 'Demo call' : 'Live calls'}</h2>
        </div>
        <div style={styles.loadingContainer}>
          <div style={styles.spinner}></div>
          <p style={styles.loadingText}>Loading live calls...</p>
        </div>
      </div>
    )
  }

  if (error && events.length === 0) {
    return (
      <div style={styles.container}>
        <div style={styles.header}>
          <h2 style={styles.title}>{demoEvent ? 'Demo call' : 'Live calls'}</h2>
        </div>
        <div style={styles.errorContainer}>
          <p style={styles.errorText}>Could not load the live calls: {error}</p>
          <button onClick={fetchEvents} style={styles.retryButton}>
            Retry
          </button>
        </div>
      </div>
    )
  }

  return (
    <div style={styles.container}>
      <div style={styles.header}>
        <h2 style={styles.title}>{demoEvent ? 'Demo call' : 'Live calls'}</h2>
        {!demoEvent && (
          <div style={styles.headerInfo}>
            <span style={styles.count}>{events.length} call{events.length !== 1 ? 's' : ''}</span>
            <button onClick={fetchEvents} style={styles.refreshButton} disabled={loading}>
              {loading ? 'Refreshing...' : 'Refresh'}
            </button>
          </div>
        )}
      </div>

      {events.length === 0 ? (
        <div style={styles.emptyState}>
          <p style={styles.emptyText}>No calls are live right now</p>
          <p style={styles.emptySubtext}>This list updates every minute. Until then, try the demo call.</p>
        </div>
      ) : (
        <div style={styles.eventGrid}>
          {events.map((event) => (
            <button
              type="button"
              key={event.streaming_url}
              data-event-card="true"
              style={styles.eventCard}
              onClick={() => onSelectEvent(event)}
            >
              <span style={styles.symbol}>{event.exchange}:{event.symbol}</span>
              <span style={styles.companyName}>{event.company_name}</span>
              <span style={styles.details}>
                Q{event.quarter} {event.year}, {formatDate(event.event_date)}
              </span>
              <span style={styles.action}>
                {event.live_transcript || demoEvent ? 'Listen and read' : 'Listen'}
              </span>
            </button>
          ))}
        </div>
      )}
    </div>
  )
}

const styles = {
  container: {
    marginBottom: '2rem',
  },
  header: {
    display: 'flex',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: '1.5rem',
    flexWrap: 'wrap',
    gap: '1rem',
  },
  title: {
    fontSize: '1.375rem',
    fontWeight: '700',
    color: '#f1f5f9',
    letterSpacing: '-0.0125em',
  },
  headerInfo: {
    display: 'flex',
    alignItems: 'center',
    gap: '1rem',
  },
  count: {
    fontSize: '0.875rem',
    color: '#94a3b8',
    fontWeight: '600',
  },
  refreshButton: {
    padding: '0.5rem 1rem',
    fontSize: '0.875rem',
    fontWeight: '600',
    color: '#e2e8f0',
    backgroundColor: '#334155',
    border: 'none',
    borderRadius: '0.375rem',
    cursor: 'pointer',
    transition: 'background-color 0.2s',
  },
  loadingContainer: {
    display: 'flex',
    flexDirection: 'column',
    alignItems: 'center',
    justifyContent: 'center',
    padding: '3rem',
    backgroundColor: '#1e293b',
    borderRadius: '0.75rem',
  },
  spinner: {
    width: '40px',
    height: '40px',
    border: '4px solid #334155',
    borderTop: '4px solid #3b82f6',
    borderRadius: '50%',
    animation: 'spin 1s linear infinite',
  },
  loadingText: {
    marginTop: '1rem',
    color: '#94a3b8',
    fontSize: '0.875rem',
  },
  errorContainer: {
    display: 'flex',
    flexDirection: 'column',
    alignItems: 'center',
    gap: '1rem',
    padding: '2rem',
    backgroundColor: '#7f1d1d',
    border: '1px solid #991b1b',
    borderRadius: '0.75rem',
  },
  errorText: {
    color: '#fecaca',
    fontSize: '0.875rem',
    textAlign: 'center',
  },
  retryButton: {
    padding: '0.5rem 1.5rem',
    fontSize: '0.875rem',
    fontWeight: '600',
    color: '#fff',
    backgroundColor: '#dc2626',
    border: 'none',
    borderRadius: '0.375rem',
    cursor: 'pointer',
  },
  emptyState: {
    textAlign: 'center',
    padding: '3rem',
    backgroundColor: '#1e293b',
    borderRadius: '0.75rem',
  },
  emptyText: {
    fontSize: '1.125rem',
    color: '#cbd5e1',
    marginBottom: '0.5rem',
  },
  emptySubtext: {
    fontSize: '0.875rem',
    color: '#64748b',
  },
  eventGrid: {
    display: 'grid',
    gridTemplateColumns: 'repeat(auto-fill, minmax(340px, 1fr))',
    gap: '1rem',
  },
  eventCard: {
    display: 'flex',
    flexDirection: 'column',
    alignItems: 'flex-start',
    gap: '0.375rem',
    padding: '1.25rem 1.5rem',
    font: 'inherit',
    color: '#e2e8f0',
    textAlign: 'left',
    backgroundColor: '#1e293b',
    borderRadius: '0.75rem',
    border: '1px solid #334155',
    transition: 'border-color 0.15s',
  },
  symbol: {
    fontSize: '0.875rem',
    fontWeight: '600',
    color: '#94a3b8',
  },
  companyName: {
    fontSize: '1.25rem',
    fontWeight: '700',
  },
  details: {
    fontSize: '0.875rem',
    color: '#cbd5e1',
  },
  action: {
    marginTop: '0.75rem',
    padding: '0.5rem 1rem',
    fontSize: '0.9375rem',
    fontWeight: '600',
    color: '#fff',
    backgroundColor: '#2563eb',
    borderRadius: '0.375rem',
  },
}

const styleSheet = document.createElement('style')
styleSheet.textContent = `
  @keyframes spin {
    0% { transform: rotate(0deg); }
    100% { transform: rotate(360deg); }
  }

  button:disabled {
    opacity: 0.5;
    cursor: not-allowed;
  }

  [data-event-card]:hover {
    border-color: #93c5fd !important;
  }
`
document.head.appendChild(styleSheet)
