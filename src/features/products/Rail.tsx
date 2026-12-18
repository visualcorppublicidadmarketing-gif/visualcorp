import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  ChevronLeft,
  ChevronRight,
  Heart,
  Eye,
  Scale,
  ArrowUpRight,
} from 'lucide-react';
import { useShowroom, variants, type Catalog } from './Showroom';
import { features } from './ProductGuide';
import { images, Photo } from './ProductPhoto';
import { starting } from './ProductQuote';
import type { Good } from './domain';
export function Rail({
  title,
  items,
  catalog,
  note,
}: {
  title: string;
  items: Good[];
  catalog: Catalog;
  note?: string;
}) {
  const track = useRef<HTMLDivElement>(null);
  const [limit, extend] = useState(24);
  const [edges, set] = useState(0);
  const [all, expand] = useState(false);
  const { favorite, star, launch, compare, selected } = useShowroom();
  const identity = items.map((x) => x.slug).join('/');
  useEffect(() => {
    const el = track.current;
    if (!el) return;
    el.scrollLeft = 0;
    extend(24);
    const measure = () =>
      set(
        (el.scrollLeft > 2 ? 1 : 0) +
          (el.scrollWidth - el.scrollLeft - el.clientWidth > 2 ? 2 : 0),
      );
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    const onScroll = () => {
      measure();
      if (
        !all &&
        el.scrollWidth - el.scrollLeft - el.clientWidth < el.clientWidth &&
        el.childElementCount < items.length
      )
        extend(el.childElementCount + 24);
    };
    el.addEventListener('scroll', onScroll, { passive: true });
    measure();
    return () => {
      ro.disconnect();
      el.removeEventListener('scroll', onScroll);
    };
  }, [identity, all]);
  useEffect(() => {
    const el = track.current;
    if (el)
      set(
        (el.scrollLeft > 2 ? 1 : 0) +
          (el.scrollWidth - el.scrollLeft - el.clientWidth > 2 ? 2 : 0),
      );
  }, [limit]);
  function slide(d: number) {
    const el = track.current;
    if (!el?.firstElementChild) return;
    const step = el.firstElementChild.getBoundingClientRect().width + 16;
    el.scrollTo({ left: (Math.round(el.scrollLeft / step) + d) * step });
  }
  if (!items.length) return null;
  return (
    <section className="pc-section" aria-label={title}>
      <div className="pc-row">
        <div>
          <h2>{title}</h2>
          {note && <small>{note}</small>}
        </div>
        {(edges > 0 || all) && (
          <div className="pc-arrows">
            <button aria-expanded={all} onClick={() => expand(!all)}>
              {all ? 'Deslizar' : 'Ver todo'}
            </button>
            {!all &&
              [-1, 1].map((d) => (
                <button
                  key={d}
                  disabled={!(edges & (d < 0 ? 1 : 2))}
                  aria-label={
                    (d < 0 ? 'Anterior en ' : 'Siguiente en ') + title
                  }
                  onClick={() => slide(d)}
                >
                  {d < 0 ? <ChevronLeft /> : <ChevronRight />}
                </button>
              ))}
          </div>
        )}
      </div>
      <div
        className="vr-window"
        data-left={!!(edges & 1)}
        data-right={!!(edges & 2)}
      >
        <div className={'pc-track' + (all ? ' vr-expanded' : '')} ref={track}>
          {(all ? items : items.slice(0, limit)).map((g) => {
            const photos = images(g),
              p = variants(g, catalog)[0],
              active = selected.includes(g.slug);
            return (
              <article className="vr-tile" key={g.slug}>
                <Link to={'/productos/' + g.slug} className="pc-card">
                  <span className="vr-image">
                    <Photo id={photos[0]} />
                    {photos.length > 1 && <Photo id={photos[1]} />}
                  </span>
                  <span className="pc-tag">
                    {g.category}
                    {g.group !== g.category ? ' · ' + g.group : ''}
                  </span>
                  <strong>{g.name}</strong>
                  <small>{features(g, p?.sku).slice(0, 2).join(' · ')}</small>
                  <span className="pc-row">
                    {starting(g, p)}
                    <ArrowUpRight size={17} />
                  </span>
                </Link>
                <button
                  className="vr-heart"
                  disabled={!p}
                  aria-label={'Favorito ' + g.name}
                  aria-pressed={favorite(g)}
                  onClick={() => star(g)}
                >
                  <Heart
                    size={18}
                    fill={favorite(g) ? 'currentColor' : 'none'}
                  />
                </button>
                <div className="vr-actions">
                  <button
                    aria-label={'Vista rápida de ' + g.name}
                    onClick={() => launch('quick', g)}
                  >
                    <Eye size={16} />
                    Vista rápida
                  </button>
                  <button
                    disabled={!p || (!active && selected.length >= 3)}
                    aria-pressed={active}
                    onClick={() => compare(g)}
                    aria-label={'Comparar ' + g.name}
                  >
                    <Scale size={16} />
                    {active ? 'En lista' : 'Comparar'}
                  </button>
                </div>
              </article>
            );
          })}
        </div>
      </div>
    </section>
  );
}
