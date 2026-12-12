// A picture of a space, or a drawn placeholder while there is no picture for that slot.
// Pictures live in client/public/spaces/<file>-800.jpg and <file>-1600.jpg (same origin: no external requests).
import { useI18n } from '../i18n/index.jsx';

const src = (file, width) => `./spaces/${file}-${width}.jpg`;

export default function SpacePhoto({ photo, hue = 222, sizes = '(max-width: 900px) 100vw, 55vw', eager = false, label, className = '' }) {
  const { lang, t } = useI18n();
  const alt = photo?.alt?.[lang] ?? photo?.alt?.en ?? '';
  if (photo?.file) {
    return (
      <img
        className={`space-photo ${className}`}
        src={src(photo.file, 800)}
        srcSet={`${src(photo.file, 800)} 800w, ${src(photo.file, 1600)} 1600w`}
        sizes={sizes}
        alt={alt}
        width={photo.width ?? 1600}
        height={photo.height ?? 1067}
        loading={eager ? 'eager' : 'lazy'}
        decoding="async"
      />
    );
  }
  return (
    <div className={`space-photo space-photo-empty ${className}`} style={{ '--hue': hue }} role="img" aria-label={`${alt} (${t('landing.photoPending')})`}>
      <svg viewBox="0 0 120 80" aria-hidden="true" preserveAspectRatio="xMidYMid slice">
        <path d="M0 62h120M14 62V30l46-16 46 16v32M38 62V44h18v18M70 44h22v10H70z" fill="none" stroke="currentColor" strokeWidth="1.1" strokeLinejoin="round" />
      </svg>
      <span>{label ?? t('landing.photoPending')}</span>
    </div>
  );
}

// Visible attribution under a photo whose licence requires it (CC BY): author, linked licence, "resized".
export function PhotoCredit({ photo }) {
  const { t } = useI18n();
  if (!photo?.file || !photo.author) return null;
  return (
    <p className="photo-credit">
      {t('landing.photoBy')} <a href={photo.source} target="_blank" rel="noopener noreferrer">{photo.author}</a>
      {' · '}<a href={photo.licenseUrl} target="_blank" rel="noopener noreferrer">{photo.license}</a>
      {photo.modified ? ` · ${t('landing.photoResized')}` : ''}
    </p>
  );
}
