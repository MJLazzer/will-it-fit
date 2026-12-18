import { useEffect, useState, type CSSProperties } from 'react';
import { qualityColor } from './theme';

/** Wowhead's image server, medium (36 px) size; null when the icon name is unknown. */
export function iconUrl(icon: string): string | null {
  return icon ? `https://wow.zamimg.com/images/wow/icons/medium/${icon}.jpg` : null;
}

/** Item picture with a quality-coloured border; a same-sized placeholder when there is no picture or it fails to load. */
export function ItemIcon({ icon, quality }: { icon: string; quality: number }) {
  const [failed, setFailed] = useState(false);
  useEffect(() => setFailed(false), [icon]);
  const style = { '--q': qualityColor(quality) } as CSSProperties;
  const url = iconUrl(icon);
  if (!url || failed) return <span className="item-icon placeholder" data-testid="icon-placeholder" style={style} aria-hidden="true" />;
  return <img className="item-icon" src={url} alt="" loading="lazy" width={36} height={36} style={style} onError={() => setFailed(true)} />;
}
