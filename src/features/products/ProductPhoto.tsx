import { Package } from 'lucide-react';
import { useState } from 'react';
import first from './photos0.webp';
import second from './photos1.webp';
import third from './photos2.webp';
import type { Good } from './domain';
export const images = (g: Good): (string | number)[] => [
  ...(g.media || []),
  ...g.photos,
  ...(g.real ? [g.real] : []),
];
export function Photo({
  id,
  label = '',
}: {
  id: number | string;
  label?: string;
}) {
  const [failed, fail] = useState<string>();
  if (id == null || id === failed)
    return (
      <span className="pc-photo pc-placeholder" aria-label={label}>
        <Package aria-hidden="true" size={22} />
      </span>
    );
  if (typeof id === 'string')
    return (
      <img
        className="pc-photo"
        loading="lazy"
        onError={() => fail(id)}
        referrerPolicy="no-referrer"
        src={
          /^(https:\/\/|data:image\/|\/[^/])/.test(id)
            ? id
            : '/images/catalog-real/' + id + '.webp'
        }
        alt={label}
      />
    );
  return (
    <span
      className="pc-photo"
      role={label ? 'img' : undefined}
      aria-label={label || undefined}
      style={{
        backgroundImage:
          'url(' + (id < 12 ? first : id < 24 ? second : third) + ')',
        backgroundPosition:
          ((id % 4) * 100) / 3 + '% ' + Math.floor((id % 12) / 4) * 50 + '%',
      }}
    />
  );
}
