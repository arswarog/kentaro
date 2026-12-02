import { useEffect, useState } from 'react';
import { api, describeError } from '../api/client.js';
import type { CampaignSummary } from '../api/types.js';
import { Banner } from '../components/Banner.js';
import { CampaignTable } from '../components/CampaignTable.js';
import { CreateCampaignDialog } from '../components/CreateCampaignDialog.js';
import { useToast } from '../components/toast-context.js';
import { navigate } from '../router/hash-router.js';

export function CampaignsPage() {
  const { toast } = useToast();
  const [campaigns, setCampaigns] = useState<CampaignSummary[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [reloadKey, setReloadKey] = useState(0);
  const [creating, setCreating] = useState(false);

  useEffect(() => {
    let active = true;
    api
      .listCampaigns()
      .then((items) => {
        if (!active) return;
        setCampaigns(items);
        setError(null);
      })
      .catch((caught: unknown) => {
        if (!active) return;
        setError(describeError(caught));
      });
    return () => {
      active = false;
    };
  }, [reloadKey]);

  const fetchAll = async () => {
    setBusy(true);
    try {
      await api.fetchAll();
      setReloadKey((key) => key + 1);
    } catch (caught) {
      toast('error', describeError(caught));
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      <header className="page-head">
        <h1>Кампании</h1>
        <div className="page-head__actions">
          <button
            type="button"
            className="btn btn--primary"
            onClick={() => setCreating(true)}
            disabled={busy}
          >
            Создать кампанию
          </button>
          <button
            type="button"
            className="btn"
            onClick={() => void fetchAll()}
            disabled={busy}
          >
            {busy ? 'Получаем из КТ…' : 'Обновить из КТ'}
          </button>
        </div>
      </header>

      {creating && (
        <CreateCampaignDialog
          onClose={() => setCreating(false)}
          onCreated={(detail) => {
            setCreating(false);
            navigate(`/campaigns/${detail.campaign.id}`);
          }}
        />
      )}

      {error && <Banner>{error}</Banner>}
      {campaigns === null && !error && <p className="muted">Загрузка…</p>}

      {campaigns !== null && campaigns.length === 0 && (
        <div className="empty">
          <p>В базе ещё нет кампаний.</p>
          <button
            type="button"
            className="btn btn--primary"
            onClick={() => void fetchAll()}
            disabled={busy}
          >
            Загрузить кампании из КТ
          </button>
        </div>
      )}

      {campaigns !== null && campaigns.length > 0 && <CampaignTable campaigns={campaigns} />}
    </>
  );
}
