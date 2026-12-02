import { ToastProvider } from './components/Toast.js';
import { CampaignPage } from './pages/CampaignPage.js';
import { CampaignsPage } from './pages/CampaignsPage.js';
import { useRoute } from './router/hash-router.js';

function App() {
  const route = useRoute();

  return (
    <ToastProvider>
      <main className="app">
        {route.kind === 'list' ? (
          <CampaignsPage />
        ) : (
          <CampaignPage key={route.id} id={route.id} />
        )}
      </main>
    </ToastProvider>
  );
}

export default App;
