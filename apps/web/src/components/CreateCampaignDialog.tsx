import { useEffect, useRef, useState, type FormEvent } from 'react';
import { api, describeError } from '../api/client.js';
import type {
  CampaignDetail,
  CreateCampaignBody,
  CreateOptions,
  OfferOption,
} from '../api/types.js';
import { Banner } from './Banner.js';

const DEFAULT_GOOGLE_URL = 'https://www.google.com/';
const GEO_CODE = /^[A-Za-z]{2}$/;

interface Props {
  onClose: () => void;
  onCreated: (detail: CampaignDetail) => void;
}

function offerLabel(offer: OfferOption): string {
  const country = offer.country.length > 0 ? ` · ${offer.country.join(', ')}` : '';
  return `${offer.id} · ${offer.name}${country}`;
}

export function CreateCampaignDialog({ onClose, onCreated }: Props) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const [options, setOptions] = useState<CreateOptions | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [loadKey, setLoadKey] = useState(0);

  const [name, setName] = useState('');
  const [geoCode, setGeoCode] = useState('');
  const [offerId, setOfferId] = useState<number | null>(null);
  const [googleUrl, setGoogleUrl] = useState(DEFAULT_GOOGLE_URL);
  const [domainId, setDomainId] = useState<number | null>(null);
  const [groupId, setGroupId] = useState<number | null>(null);
  const [sourceId, setSourceId] = useState<number | null>(null);

  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (dialog && !dialog.open) dialog.showModal();
  }, []);

  useEffect(() => {
    let active = true;
    api
      .createOptions()
      .then((loadedOptions) => {
        if (!active) return;
        setOptions(loadedOptions);
        setDomainId(loadedOptions.domains[0]?.id ?? null);
        setGroupId(loadedOptions.groups[0]?.id ?? null);
        setSourceId(loadedOptions.trafficSources[0]?.id ?? null);
        setOfferId(loadedOptions.offers[0]?.id ?? null);
      })
      .catch((caught: unknown) => {
        if (active) setLoadError(describeError(caught));
      });
    return () => {
      active = false;
    };
  }, [loadKey]);

  const loading = options === null && loadError === null;
  const ready =
    !loading &&
    name.trim() !== '' &&
    GEO_CODE.test(geoCode) &&
    offerId !== null &&
    domainId !== null &&
    groupId !== null &&
    sourceId !== null;

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (!ready || offerId === null || domainId === null || groupId === null || sourceId === null) {
      return;
    }
    const body: CreateCampaignBody = {
      name: name.trim(),
      geoCode: geoCode.toUpperCase(),
      offerId,
      domainId,
      groupId,
      trafficSourceId: sourceId,
      googleUrl: googleUrl.trim() === '' ? undefined : googleUrl.trim(),
    };
    setBusy(true);
    setError(null);
    try {
      onCreated(await api.createCampaign(body));
    } catch (caught) {
      setError(describeError(caught));
    } finally {
      setBusy(false);
    }
  };

  return (
    <dialog
      ref={dialogRef}
      className="modal"
      onCancel={(event) => {
        event.preventDefault();
        onClose();
      }}
      onClick={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <form className="modal__form" onSubmit={(event) => void submit(event)}>
        <h2 className="modal__title">Создать кампанию</h2>

        {loadError && (
          <>
            <Banner>{loadError}</Banner>
            <button
              type="button"
              className="btn"
              onClick={() => {
                setLoadError(null);
                setLoadKey((key) => key + 1);
              }}
            >
              Повторить
            </button>
          </>
        )}
        {loading && <p className="muted">Загружаем домены, группы и офферы…</p>}
        {error && <Banner>{error}</Banner>}

        <div className="form-grid">
          <label className="field">
            <span className="field__label">Название</span>
            <input
              autoFocus
              value={name}
              maxLength={255}
              disabled={busy || options === null}
              onChange={(event) => setName(event.target.value)}
            />
          </label>

          <label className="field">
            <span className="field__label">Гео-код</span>
            <input
              value={geoCode}
              maxLength={2}
              placeholder="DE"
              disabled={busy || options === null}
              onChange={(event) => setGeoCode(event.target.value.toUpperCase())}
            />
          </label>

          <label className="field field--wide">
            <span className="field__label">Оффер</span>
            <select
              value={offerId ?? ''}
              disabled={busy || options === null}
              onChange={(event) => setOfferId(Number(event.target.value))}
            >
              {options === null && <option value="">Загрузка…</option>}
              {(options?.offers ?? []).map((offer) => (
                <option key={offer.id} value={offer.id}>
                  {offerLabel(offer)}
                </option>
              ))}
            </select>
          </label>

          <label className="field">
            <span className="field__label">Домен</span>
            <select
              value={domainId ?? ''}
              disabled={busy || options === null}
              onChange={(event) => setDomainId(Number(event.target.value))}
            >
              {(options?.domains ?? []).map((domain) => (
                <option key={domain.id} value={domain.id}>
                  {domain.name}
                  {domain.state && domain.state !== 'active' ? ` (${domain.state})` : ''}
                </option>
              ))}
            </select>
          </label>

          <label className="field">
            <span className="field__label">Группа</span>
            <select
              value={groupId ?? ''}
              disabled={busy || options === null}
              onChange={(event) => setGroupId(Number(event.target.value))}
            >
              {(options?.groups ?? []).map((group) => (
                <option key={group.id} value={group.id}>
                  {group.name}
                </option>
              ))}
            </select>
          </label>

          <label className="field">
            <span className="field__label">Источник</span>
            <select
              value={sourceId ?? ''}
              disabled={busy || options === null}
              onChange={(event) => setSourceId(Number(event.target.value))}
            >
              {(options?.trafficSources ?? []).map((source) => (
                <option key={source.id} value={source.id}>
                  {source.name}
                  {source.state && source.state !== 'active' ? ` (${source.state})` : ''}
                </option>
              ))}
            </select>
          </label>

          <label className="field field--wide">
            <span className="field__label">URL для редиректа</span>
            <input
              value={googleUrl}
              disabled={busy || options === null}
              onChange={(event) => setGoogleUrl(event.target.value)}
            />
            <span className="modal__hint">
              На этот адрес уходит трафик из указанной страны; остальные попадают на оффер.
            </span>
          </label>
        </div>

        <footer className="modal__actions">
          <button type="button" className="btn" onClick={onClose} disabled={busy}>
            Отмена
          </button>
          <button type="submit" className="btn btn--primary" disabled={!ready || busy}>
            {busy ? 'Создаём…' : 'Создать'}
          </button>
        </footer>
      </form>
    </dialog>
  );
}
