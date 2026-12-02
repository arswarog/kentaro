import { useEffect, useMemo, useState } from 'react';
import { api, describeError } from '../api/client.js';
import type {
  CampaignChange,
  CampaignDetail,
  CampaignPatch,
  OfferCatalogItem,
  OfferPatch,
  RemoteCampaign,
  StreamPatch,
} from '../api/types.js';
import { Banner } from '../components/Banner.js';
import { CampaignEditor } from '../components/CampaignEditor.js';
import { CampaignView } from '../components/CampaignView.js';
import { diffCampaignTree } from '../diff/tree-diff.js';
import { formatAgo } from '../format.js';
import { navigate } from '../router/hash-router.js';

type Mode = 'local' | 'remote' | 'compare';
type Busy = 'fetch' | 'pull' | 'push' | 'draft' | null;

export function CampaignPage({ id }: { id: number }) {
  const [detail, setDetail] = useState<CampaignDetail | null>(null);
  const [remote, setRemote] = useState<RemoteCampaign | null>(null);
  const [catalog, setCatalog] = useState<OfferCatalogItem[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [busy, setBusy] = useState<Busy>(null);
  const [mode, setMode] = useState<Mode>('local');
  const [reloadKey, setReloadKey] = useState(0);
  const [editorKey, setEditorKey] = useState(0);

  useEffect(() => {
    let active = true;
    api
      .getCampaign(id)
      .then(async (loaded) => {
        if (!active) return;
        setDetail(loaded);
        // Editor fields are uncontrolled: remount them only once fresh data is in state.
        setEditorKey((key) => key + 1);
        setError(null);
        const remoteVersion = loaded.sameAsRemote ? null : await api.getRemote(id);
        if (active) setRemote(remoteVersion);
      })
      .catch((caught: unknown) => {
        if (!active) return;
        setError(describeError(caught));
      });
    return () => {
      active = false;
    };
  }, [id, reloadKey]);

  useEffect(() => {
    let active = true;
    api
      .listOffers('')
      .then((offers) => {
        if (active) setCatalog(offers);
      })
      .catch(() => {
        if (active) setCatalog([]);
      });
    return () => {
      active = false;
    };
  }, []);

  const diff = useMemo(
    () => (detail && remote && !remote.removedInRemote ? diffCampaignTree(detail, remote) : null),
    [detail, remote],
  );

  const runDraft = (work: () => Promise<CampaignDetail>) => {
    setBusy('draft');
    setNotice(null);
    work()
      .then((updated) => {
        setDetail(updated);
        setEditorKey((key) => key + 1);
        setError(null);
      })
      .catch((caught: unknown) => setError(describeError(caught)))
      .finally(() => setBusy(null));
  };

  const fetchNow = async () => {
    setBusy('fetch');
    setNotice(null);
    try {
      const report = await api.fetchOne(id);
      if (report.results.some((result) => result.status === 'pending')) setMode('compare');
      setReloadKey((key) => key + 1);
    } catch (caught) {
      setError(describeError(caught));
    } finally {
      setBusy(null);
    }
  };

  const pullNow = async () => {
    setBusy('pull');
    setNotice(null);
    try {
      await api.pull(id);
      setMode('local');
      setReloadKey((key) => key + 1);
    } catch (caught) {
      setError(describeError(caught));
    } finally {
      setBusy(null);
    }
  };

  const pushNow = async () => {
    setBusy('push');
    setNotice(null);
    try {
      const result = await api.push(id);
      setNotice(`Отправлено в КТ: ${result.changes} правок`);
      setReloadKey((key) => key + 1);
    } catch (caught) {
      setError(describeError(caught));
    } finally {
      setBusy(null);
    }
  };

  const discardNow = () => {
    runDraft(async () => {
      const updated = await api.discardDraft(id);
      setMode('local');
      setNotice('Правки сброшены');
      return updated;
    });
  };

  const goBack = (event: { preventDefault: () => void }) => {
    event.preventDefault();
    navigate('/campaigns');
  };

  if (!detail) {
    return (
      <>
        <a className="back" href="#/campaigns" onClick={goBack}>
          ← Кампании
        </a>
        {error ? <Banner>{error}</Banner> : <p className="muted">Загрузка…</p>}
      </>
    );
  }

  const campaign = detail.campaign;
  const changesCount = detail.changes.length;
  const hasRemote = remote !== null;
  const remoteRemoved = remote?.removedInRemote === true;
  const remoteCampaign = remote?.campaign ?? null;
  const editable = campaign.removedAt === null;

  return (
    <>
      <header className="page-head">
        <div>
          <a className="back" href="#/campaigns" onClick={goBack}>
            ← Кампании
          </a>
          <h1>{campaign.name}</h1>
          <div className="badges">
            <span className={`badge badge--${campaign.state}`}>{campaign.state}</span>
            {campaign.removedAt !== null && (
              <span className="badge badge--danger">удалена в КТ</span>
            )}
            {editable && changesCount > 0 && (
              <span className="badge badge--warn">правок: {changesCount}</span>
            )}
            {hasRemote && !remoteRemoved && (
              <span className="badge badge--warn">есть версия из КТ</span>
            )}
            {remoteRemoved && <span className="badge badge--danger">в КТ удалена</span>}
          </div>
        </div>
        <div className="toolbar">
          <button
            type="button"
            className="btn"
            onClick={() => void fetchNow()}
            disabled={busy !== null}
          >
            {busy === 'fetch' ? 'Получаем…' : 'Получить из КТ'}
          </button>
          <button
            type="button"
            className="btn"
            onClick={() => void pullNow()}
            disabled={busy !== null || !hasRemote}
          >
            {busy === 'pull' ? 'Применяем…' : 'Применить из КТ'}
          </button>
          <button
            type="button"
            className="btn btn--primary"
            onClick={() => void pushNow()}
            disabled={busy !== null || changesCount === 0}
          >
            {busy === 'push' ? 'Отправляем…' : 'Отправить в КТ'}
          </button>
          <button
            type="button"
            className="btn"
            onClick={discardNow}
            disabled={busy !== null || changesCount === 0}
          >
            Сбросить правки
          </button>
        </div>
      </header>

      <p className="muted">
        {campaign.alias} · #{campaign.id} · КТ обновлено {campaign.remoteUpdatedAt} · наша версия{' '}
        {formatAgo(campaign.syncedAt)}
        {campaign.removedAt !== null ? ` · удалена ${formatAgo(campaign.removedAt)}` : ''}
      </p>

      {error && <Banner>{error}</Banner>}
      {notice && <Banner tone="info">{notice}</Banner>}
      {changesCount > 0 && (
        <Banner tone="info">
          Несохранённых правок: {changesCount}. Они хранятся на сервере и уйдут в КТ по кнопке
          «Отправить в КТ».
        </Banner>
      )}
      {remoteRemoved && (
        <Banner tone="warn">
          Кампания удалена в Keitaro. «Применить из КТ» пометит её и её потоки удалёнными.
        </Banner>
      )}

      {diff && (
        <nav className="tabs">
          <button
            type="button"
            className={mode === 'local' ? 'tab tab--active' : 'tab'}
            onClick={() => setMode('local')}
          >
            {editable ? 'Редактирование' : 'Наша версия'}
          </button>
          <button
            type="button"
            className={mode === 'remote' ? 'tab tab--active' : 'tab'}
            onClick={() => setMode('remote')}
          >
            Версия из КТ
          </button>
          <button
            type="button"
            className={mode === 'compare' ? 'tab tab--active' : 'tab'}
            onClick={() => setMode('compare')}
          >
            Сравнение
          </button>
        </nav>
      )}

      {(!diff || mode === 'local') &&
        (editable ? (
          <CampaignEditor
            key={editorKey}
            detail={detail}
            catalog={catalog}
            disabled={busy !== null}
            onCampaign={(patch: CampaignPatch) => runDraft(() => api.patchCampaign(id, patch))}
            onStream={(streamId: number, patch: StreamPatch) =>
              runDraft(() => api.patchStream(id, streamId, patch))
            }
            onOffer={(streamId: number, offerId: number, patch: OfferPatch) =>
              runDraft(() => api.putOffer(id, streamId, offerId, patch))
            }
            onOfferFixed={(streamId: number, offerId: number, fixed: boolean) =>
              runDraft(() => api.setOfferFixed(id, streamId, offerId, fixed))
            }
            onOfferRemoved={(streamId: number, offerId: number, removed: boolean) =>
              runDraft(() => api.setOfferRemoved(id, streamId, offerId, removed))
            }
            onRemoveOffer={(streamId: number, offerId: number) =>
              runDraft(() => api.removeOffer(id, streamId, offerId))
            }
            onAddOffer={(streamId: number, offerId: number) =>
              runDraft(() => api.putOffer(id, streamId, offerId, { state: 'active' }))
            }
            onRevert={(change: CampaignChange) => runDraft(() => api.revertField(id, change))}
          />
        ) : (
          <CampaignView
            title="Наша версия"
            campaign={campaign}
            streams={detail.streams}
            diff={diff}
          />
        ))}

      {diff && mode === 'remote' && remoteCampaign && (
        <CampaignView
          title="Версия из КТ"
          campaign={remoteCampaign}
          streams={remote?.streams ?? []}
          diff={diff}
        />
      )}
      {diff && mode === 'compare' && remoteCampaign && (
        <div className="compare">
          <CampaignView
            title="Наша версия"
            campaign={campaign}
            streams={detail.streams}
            diff={diff}
          />
          <CampaignView
            title="Версия из КТ"
            campaign={remoteCampaign}
            streams={remote?.streams ?? []}
            diff={diff}
          />
        </div>
      )}
    </>
  );
}
