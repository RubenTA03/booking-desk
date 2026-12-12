// Photo gallery of one space: a large picture, thumbnails to switch, and a full-screen viewer
// (the shared Modal: focus stays inside, Escape closes) with previous / next buttons and arrow keys.
import { useEffect, useState } from 'react';
import { useI18n } from '../i18n/index.jsx';
import { Modal } from './Modal.jsx';
import SpacePhoto from './SpacePhoto.jsx';

export default function Gallery({ space }) {
  const { t, lang } = useI18n();
  const [index, setIndex] = useState(0);
  const [open, setOpen] = useState(false);
  const photos = space.photos;
  const current = photos[index];
  const step = (delta) => setIndex((i) => (i + delta + photos.length) % photos.length);

  useEffect(() => {
    if (!open) return undefined;
    const onKey = (e) => {
      if (e.key === 'ArrowLeft') step(-1);
      if (e.key === 'ArrowRight') step(1);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, photos.length]);

  const credit = (p) => (p.file && p.author ? `${t('landing.photoBy')} ${p.author} · ${p.license}` : null);
  const position = t('landing.photoOf', { n: index + 1, total: photos.length });

  return (
    <div className="gallery">
      <button type="button" className="gallery-main" onClick={() => setOpen(true)} aria-label={t('landing.openPhotos', { name: space.name })}>
        <span className="gallery-frame" data-parallax>
          <SpacePhoto key={index} photo={current} hue={space.hue} className="gallery-image" />
        </span>
        <span className="gallery-count" aria-hidden="true">{index + 1} / {photos.length}</span>
      </button>
      {photos.length > 1 && (
        <ul className="gallery-thumbs" aria-label={t('landing.photosOf', { name: space.name })}>
          {photos.map((p, i) => (
            <li key={p.alt.en}>
              <button type="button" aria-pressed={i === index} aria-label={p.alt[lang] ?? p.alt.en} onClick={() => setIndex(i)}>
                <SpacePhoto photo={p} hue={space.hue} sizes="120px" label="" />
              </button>
            </li>
          ))}
        </ul>
      )}
      {credit(current) && <p className="gallery-credit">{credit(current)}</p>}

      {open && (
        <Modal title={`${space.name} · ${position}`} size="photo" onClose={() => setOpen(false)}>
          <figure className="lightbox">
            <div className="lightbox-stage">
              <SpacePhoto key={index} photo={current} hue={space.hue} sizes="96vw" eager />
              {photos.length > 1 && (
                <>
                  <button type="button" className="lightbox-nav lightbox-prev" onClick={() => step(-1)} aria-label={t('landing.previousPhoto')}>‹</button>
                  <button type="button" className="lightbox-nav lightbox-next" onClick={() => step(1)} aria-label={t('landing.nextPhoto')} data-autofocus>›</button>
                </>
              )}
            </div>
            <figcaption>
              <span>{current.alt[lang] ?? current.alt.en}</span>
              {credit(current) && <small>{credit(current)}</small>}
            </figcaption>
          </figure>
        </Modal>
      )}
    </div>
  );
}
