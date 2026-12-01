import { CampaignPage } from './pages/CampaignPage.js';
import { CampaignsPage } from './pages/CampaignsPage.js';
import { useRoute } from './router/hash-router.js';

function App() {
  const route = useRoute();

  return (
    <main className="app">
      {route.kind === 'list' ? (
        <CampaignsPage />
      ) : (
        <CampaignPage key={route.id} id={route.id} />
      )}
    </main>
  );
}

export default App;
