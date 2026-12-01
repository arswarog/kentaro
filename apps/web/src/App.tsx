import { useEffect, useState } from 'react';

interface Health {
  status: string;
  uptime: number;
  timestamp: string;
}

type State =
  | { kind: 'loading' }
  | { kind: 'ok'; health: Health }
  | { kind: 'error'; message: string };

function App() {
  const [state, setState] = useState<State>({ kind: 'loading' });

  useEffect(() => {
    let active = true;

    fetch('/api/health')
      .then(async (res) => {
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        return (await res.json()) as Health;
      })
      .then((health) => {
        if (active) setState({ kind: 'ok', health });
      })
      .catch((err: unknown) => {
        if (!active) return;
        setState({
          kind: 'error',
          message: err instanceof Error ? err.message : String(err),
        });
      });

    return () => {
      active = false;
    };
  }, []);

  return (
    <main className="app">
      <h1>Kentaro</h1>

      <section className="card">
        <h2>API health</h2>
        {state.kind === 'loading' && <p>Checking…</p>}
        {state.kind === 'ok' && (
          <dl>
            <dt>status</dt>
            <dd className="ok">{state.health.status}</dd>
            <dt>uptime</dt>
            <dd>{state.health.uptime.toFixed(1)}s</dd>
            <dt>timestamp</dt>
            <dd>{state.health.timestamp}</dd>
          </dl>
        )}
        {state.kind === 'error' && (
          <p className="error">API unavailable: {state.message}</p>
        )}
      </section>
    </main>
  );
}

export default App;
