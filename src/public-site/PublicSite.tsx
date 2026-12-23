import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, NavLink, Outlet, useLocation, useParams, useSearchParams } from 'react-router-dom';
import { motion, useReducedMotion } from 'motion/react';
import { Gamepad2, ArrowDownRight, ArrowRight, ArrowUpRight, Check, ChevronDown, ChevronRight, Globe2, LogIn, MapPin, MessageCircle, Phone, Printer, ScanLine, Scissors, Shirt, Sparkles, Store, PanelsTopLeft, Sun, Moon, UserPlus } from 'lucide-react';
import { useWorkspace } from '../app/workspace';
import { allowed } from '../features/products/access';
import { useAuth } from '../auth/AuthProvider';
import { supabase, supabaseConfigured } from '../lib/supabaseClient';
import { Avatar, getGoogleAvatarUrl } from '../components/ui/Avatar';
import { Card as ShadcnCard } from '../components/ui/card';
import { getGoogleMapsEmbedUrl, getGoogleMapsOpenUrl, isGoogleMapsUrl } from '../lib/maps';
import { multiProductQuoteService, publicAddress, publicServiceFamilies, serviceDeliverableTags, serviceDetailContent, serviceProjectPrompts, type PublicServiceId } from './content.ts';
import { EnvironmentBrandingMatrix, InteractiveCatalogGallery, PanoramicCategoryStrips, ServiceVisualShowcase, StrategicBenefitsGrid } from './SolutionsComponents';
import { Title3D } from './Title3D';
import { ServiceKeycap, getServiceKeycapColor } from './ServiceKeycap';
import { AboutHero, ContactHero, ProcessHero } from './CompanyHeroes';
import { companyProcessSteps } from './company-hero-content';
import { clearQuoteConfiguratorDraft, QuoteConfigurator, type QuoteDraft } from './quote/QuoteConfigurator';
import { resolveQuoteSourceChannel, STOREFRONT_SKU_PARAM, type StorefrontQuoteSourceChannel } from './storefrontCatalog';
import { AnimatedList, BorderBeam, ScrollProgress, SpotlightLayer, clearSpotlight, updateSpotlight, PulsingBeacon, AnimatedShinyText } from '../components/ui/MagicComponents';
import { FloatInput, FloatTextarea, FeedbackAlert } from '../components/ui/FormControls';
import { SelectDropdown } from '../components/ui/SelectDropdown';
import { AnimatedThemeToggler } from '../components/ui/AnimatedThemeToggler';
import { PublicSiteContextMenu } from './PublicSiteContextMenu';
import { FooterParticles } from './FooterParticles';
import { MobileBottomNavigation } from './MobileBottomNavigation';
import { AmbientVideoLayer, type AmbientVideoClip } from './AmbientVideoLayer';
import { DirectionalViewTransition, ViewTransitionLink } from './ViewTransitionLink';
import { BrandBeforeAfterShowcase } from './BrandBeforeAfterShowcase';
import { CreativeToolLink } from './tools/CreativeToolLink';
import { PageMeta } from './seo';
import './public-site-v2.css';
import './view-transitions.css';
import './glass-system.css';
import './public-navigation.css';
import './public-footer.css';
import './contact-page.css';
import './home-hero.css';
import './public-theme.css';
import './service-detail.css';
import './mobile-bottom-navigation.css';
import './navigation-refinement.css';
import './ui-libraries.css';
import './glass-refresh.css';
import './public-motion.css';

const wordmark = '/brand/visualcorp-wordmark.png';
const familyInfo = (id) => publicServiceFamilies.find((family) => family.id === id);
const serviceIcons = { impresion: Printer, 'gran-formato': PanelsTopLeft, rotulos: Store, textil: Shirt, corte: Scissors, eventos: ScanLine };
const ROTULOS_LOCAL_PAGE_URL = 'https://visualcorp-suite.vercel.app/servicios/rotulos';
const ROTULOS_LOCAL_IMAGE_URL = 'https://visualcorp-suite.vercel.app/images/cases/d-snack-bar-corporeo.jpg';
const ROTULOS_LOCAL_DESCRIPTION = 'Rótulos luminosos y letras corpóreas en Milagro. Comparte una foto del espacio, medidas aproximadas, logotipo y fecha ideal para orientar tu cotización con Visual Corp.';
const ROTULOS_LOCAL_WHATSAPP_URL = `https://wa.me/593967872396?text=${encodeURIComponent('Hola, vi el caso de d Snack Bar en la página de rótulos de Visual Corp y quiero consultar una idea. Ciudad o sector: ___. Foto del espacio: ___. Medidas aproximadas: ___. Logotipo o texto: ___. Fecha ideal: ___. Origen: web_visualcorp · campaña: rotulos_milagro_local.')}`;
const ROTULOS_LOCAL_SCHEMA = {
  '@context': 'https://schema.org',
  '@graph': [
    {
      '@type': 'LocalBusiness',
      '@id': 'https://visualcorp-suite.vercel.app/#visual-corp',
      name: 'Visual Corp',
      url: 'https://visualcorp-suite.vercel.app/',
      logo: 'https://visualcorp-suite.vercel.app/brand/visualcorp-wordmark.png',
      image: ROTULOS_LOCAL_IMAGE_URL,
      telephone: '+593999430219',
      address: {
        '@type': 'PostalAddress',
        streetAddress: 'Av. Jaime Roldós y General Andrade',
        addressLocality: 'Milagro',
        addressRegion: 'Guayas',
        addressCountry: 'EC',
      },
      openingHoursSpecification: [
        { '@type': 'OpeningHoursSpecification', dayOfWeek: 'https://schema.org/Monday', opens: '09:30', closes: '18:00' },
        { '@type': 'OpeningHoursSpecification', dayOfWeek: ['https://schema.org/Tuesday', 'https://schema.org/Wednesday', 'https://schema.org/Thursday', 'https://schema.org/Friday'], opens: '08:30', closes: '18:00' },
        { '@type': 'OpeningHoursSpecification', dayOfWeek: 'https://schema.org/Saturday', opens: '08:30', closes: '12:30' },
      ],
    },
    {
      '@type': 'Service',
      name: 'Rótulos luminosos y letras corpóreas en Milagro',
      serviceType: 'Rótulos luminosos y letras corpóreas',
      description: ROTULOS_LOCAL_DESCRIPTION,
      provider: { '@id': 'https://visualcorp-suite.vercel.app/#visual-corp' },
      areaServed: { '@type': 'City', name: 'Milagro' },
      image: ROTULOS_LOCAL_IMAGE_URL,
      url: ROTULOS_LOCAL_PAGE_URL,
    },
    {
      '@type': 'BreadcrumbList',
      itemListElement: [
        { '@type': 'ListItem', position: 1, name: 'Inicio', item: 'https://visualcorp-suite.vercel.app/' },
        { '@type': 'ListItem', position: 2, name: 'Servicios', item: 'https://visualcorp-suite.vercel.app/servicios' },
        { '@type': 'ListItem', position: 3, name: 'Rótulos luminosos y letras corpóreas en Milagro', item: ROTULOS_LOCAL_PAGE_URL },
      ],
    },
  ],
};

const whatsappHref = (phone: string) => {
  const digits = String(phone || '').replace(/\D/g, '');
  const international = digits.startsWith('593') ? digits : `593${digits.replace(/^0/, '')}`;
  return `https://wa.me/${international}`;
};

const socialHosts = {
  instagram: ['instagram.com', 'www.instagram.com'],
  facebook: ['facebook.com', 'www.facebook.com', 'm.facebook.com'],
  tiktok: ['tiktok.com', 'www.tiktok.com'],
};

function socialHref(platform: keyof typeof socialHosts, value: string) {
  const input = String(value || '').trim();
  if (!input) return '';
  if (/^(?:https?:\/\/)?(?:www\.)?(?:instagram|facebook|tiktok)\.com(?:\/|$)/i.test(input)) {
    try {
      const url = new URL(/^https?:\/\//i.test(input) ? input : `https://${input}`);
      if (!socialHosts[platform].includes(url.hostname.toLowerCase())) return '';
      url.protocol = 'https:';
      return url.toString();
    } catch { return ''; }
  }
  if (/^[a-z][a-z\d+.-]*:/i.test(input)) return '';
  const handle = input.replace(/^@/, '').replace(/^\/+|\/+$/g, '');
  if (!/^[\w.-]+$/.test(handle)) return '';
  if (platform === 'tiktok') return `https://www.tiktok.com/@${encodeURIComponent(handle)}`;
  return `https://www.${platform}.com/${encodeURIComponent(handle)}/`;
}

function socialLinks(settings: any) {
  return [
    { platform: 'instagram' as const, label: 'Instagram', value: settings.instagram, detail: settings.instagram?.startsWith('@') ? settings.instagram : 'Ver perfil' },
    { platform: 'facebook' as const, label: 'Facebook', value: settings.facebook, detail: 'Visual Corp' },
    { platform: 'tiktok' as const, label: 'TikTok', value: settings.tiktok, detail: settings.tiktok?.startsWith('@') ? settings.tiktok : 'Ver perfil' },
  ].map((social) => ({ ...social, href: socialHref(social.platform, social.value) })).filter((social) => social.href);
}

function SocialMark({ platform, size = 16 }: { platform: keyof typeof socialHosts; size?: number }) {
  if (platform === 'facebook') return <svg className={`social-mark social-mark-${platform}`} width={size} height={size} viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M13.55 21v-8.2h2.76l.41-3.2h-3.17V7.56c0-.93.26-1.56 1.59-1.56h1.7V3.14C16.02 3.05 15.2 3 14.23 3c-2.86 0-4.82 1.75-4.82 4.96V9.6H6.65v3.2h2.76V21h4.14Z"/></svg>;
  if (platform === 'tiktok') return <svg className={`social-mark social-mark-${platform}`} width={size} height={size} viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M19.59 6.69a4.83 4.83 0 0 1-3.77-4.33V2h-3.55v13.67a2.9 2.9 0 0 1-2.9 2.9 2.9 2.9 0 0 1-2.9-2.9 2.9 2.9 0 0 1 2.9-2.9c.28 0 .55.04.81.12V9.27a6.48 6.48 0 0 0-.81-.05 6.45 6.45 0 1 0 6.45 6.45V8.55a8.3 8.3 0 0 0 4.86 1.57V6.57c-.36 0-.72.04-1.09.12Z"/></svg>;
  return <svg className={`social-mark social-mark-${platform}`} width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><rect x="3.5" y="3.5" width="17" height="17" rx="5"/><circle cx="12" cy="12" r="4"/><circle cx="17.6" cy="6.7" r=".85" fill="currentColor" stroke="none"/></svg>;
}

function SiteTitle({ children }) {
  useEffect(() => { document.title = `${children} · Visual Corp`; }, [children]);
  return null;
}

function StructuredData({ id, data }: { id: string; data: Record<string, unknown> }) {
  const serialized = JSON.stringify(data);
  useEffect(() => {
    let script = document.getElementById(id) as HTMLScriptElement | null;
    const created = !script;
    if (!script) {
      script = document.createElement('script');
      script.id = id;
      script.type = 'application/ld+json';
      document.head.append(script);
    }
    const previous = script.textContent;
    script.textContent = serialized;
    return () => {
      if (created) script?.remove();
      else if (script && previous !== null) script.textContent = previous;
    };
  }, [id, serialized]);
  return null;
}

function BrandLink({ onClick = undefined, footer = false, theme = 'dark' }) {
  const isHome = useLocation().pathname === '/';
  const logoSrc = theme === 'light'
    ? wordmark
    : (isHome || footer)
      ? '/brand/visualcorp-wordmark-white-original.png'
      : '/brand/visualcorp-wordmark-dark.png';
  return <Link className={`site-brand${footer ? ' site-brand-footer' : ''}${isHome ? ' home-brand' : ''}`} to="/" onClick={onClick} aria-label="Visual Corp, inicio"><img src={logoSrc} alt="Visual Corp — Agencia Creativa" /></Link>;
}

function SiteHeader({ theme, onThemeChange, publicRoutes }: { theme: 'light' | 'dark'; onThemeChange: (theme: 'light' | 'dark') => void; publicRoutes: string[] }) {
  const { data } = useWorkspace();
  const auth = useAuth();
  const { user } = auth;
  const showProducts = allowed(auth);
  const location = useLocation();
  const [openMenu, setOpenMenu] = useState<'services' | 'explore' | 'company' | null>(null);
  const headerRef = useRef(null);
  const servicesRef = useRef(null);
  const exploreRef = useRef(null);
  const companyRef = useRef(null);
  const focusPanelOnOpen = useRef(false);
  const closeNavigation = () => setOpenMenu(null);
  const closeAndRestoreFocus = () => {
    if (openMenu) ({ services: servicesRef, explore: exploreRef, company: companyRef })[openMenu].current?.focus();
    closeNavigation();
  };
  const handleNavigationKey = (event: React.KeyboardEvent<HTMLElement>) => {
    const target = event.target as HTMLElement;
    const items = Array.from(event.currentTarget.querySelectorAll<HTMLElement>('a, button'));
    const index = items.indexOf(target);
    if (index < 0) return;
    if (['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(event.key)) {
      event.preventDefault();
      closeNavigation();
      const next = event.key === 'Home' ? 0 : event.key === 'End' ? items.length - 1 : (index + (event.key === 'ArrowRight' ? 1 : -1) + items.length) % items.length;
      items[next]?.focus();
    } else if (event.key === 'ArrowDown' && target instanceof HTMLButtonElement) {
      event.preventDefault();
      const group = target === servicesRef.current ? 'services' : target === exploreRef.current ? 'explore' : 'company';
      if (openMenu === group) document.getElementById(`site-${group}-panel`)?.querySelector<HTMLAnchorElement>('a')?.focus();
      else { focusPanelOnOpen.current = true; setOpenMenu(group); }
    }
  };
  useEffect(() => {
    if (openMenu && focusPanelOnOpen.current) {
      focusPanelOnOpen.current = false;
      document.getElementById(`site-${openMenu}-panel`)?.querySelector<HTMLAnchorElement>('a')?.focus();
    }
  }, [openMenu]);
  useEffect(() => {
    closeNavigation();
  }, [location.pathname]);
  useEffect(() => {
    const layoutChange = window.matchMedia('(max-width: 1100px)');
    const handleLayoutChange = () => closeNavigation();
    layoutChange.addEventListener('change', handleLayoutChange);
    return () => layoutChange.removeEventListener('change', handleLayoutChange);
  }, []);
  useEffect(() => {
    const handlePointer = (event) => {
      if (!headerRef.current?.contains(event.target)) closeNavigation();
    };
    const handleEscape = (event) => {
      if (event.key !== 'Escape') return;
      if (openMenu) {
        const trigger = { services: servicesRef, explore: exploreRef, company: companyRef }[openMenu];
        setOpenMenu(null);
        trigger.current?.focus();
      }
    };
    document.addEventListener('pointerdown', handlePointer);
    document.addEventListener('focusin', handlePointer);
    document.addEventListener('keydown', handleEscape);
    return () => {
      document.removeEventListener('pointerdown', handlePointer);
      document.removeEventListener('focusin', handlePointer);
      document.removeEventListener('keydown', handleEscape);
    };
  }, [openMenu]);
  const services = data.services.filter((service) => service.enabled);
  const serviceIsActive = location.pathname.startsWith('/servicios');
  const exploreIsActive = ['/productos','/soluciones', '/herramientas', '/portafolio', '/publicaciones', '/blog', '/tienda/promociones'].some((path) => location.pathname === path || location.pathname.startsWith(`${path}/`));
  const companyIsActive = ['/nosotros', '/como-trabajamos', '/contacto'].includes(location.pathname);
  const storeIsActive = location.pathname.startsWith('/tienda') && !location.pathname.startsWith('/tienda/promociones');
  const userDisplayName = user?.user_metadata?.full_name || user?.user_metadata?.name || 'Tu cuenta';
  const userAvatar = getGoogleAvatarUrl(user);
  const AdminAccessIcon = user ? PanelsTopLeft : LogIn;
  return <>
  <header className={`site-header${user ? ' has-session' : ''}`} ref={headerRef}>
    <div className="site-header-inner"><BrandLink onClick={closeNavigation} theme={theme} />
      <nav className="site-nav" aria-label="Navegación principal" onKeyDown={handleNavigationKey}>
        <NavLink to="/" end onClick={closeNavigation} className={({ isActive }) => `site-nav-link${isActive ? ' is-active' : ''}`}>Inicio</NavLink>
        <button ref={servicesRef} type="button" className={`site-nav-trigger${serviceIsActive || openMenu === 'services' ? ' is-active' : ''}`} aria-expanded={openMenu === 'services'} aria-controls="site-services-panel" onClick={() => setOpenMenu((current) => current === 'services' ? null : 'services')}>Servicios<ChevronDown size={15} aria-hidden="true" /></button>
        <button ref={exploreRef} type="button" className={`site-nav-trigger${exploreIsActive || openMenu === 'explore' ? ' is-active' : ''}`} aria-expanded={openMenu === 'explore'} aria-controls="site-explore-panel" onClick={() => setOpenMenu((current) => current === 'explore' ? null : 'explore')}>Explorar<ChevronDown size={15} aria-hidden="true" /></button>
        <button ref={companyRef} type="button" className={`site-nav-trigger${companyIsActive || openMenu === 'company' ? ' is-active' : ''}`} aria-expanded={openMenu === 'company'} aria-controls="site-company-panel" onClick={() => setOpenMenu((current) => current === 'company' ? null : 'company')}>La empresa<ChevronDown size={15} aria-hidden="true" /></button>
        <Link to="/tienda" onClick={closeNavigation} className={`site-nav-link${storeIsActive ? ' is-active' : ''}`}>Tienda</Link>
        <Link to="/pagos" onClick={closeNavigation} className={`site-nav-link${location.pathname === '/pagos' ? ' is-active' : ''}`}>Pagos</Link>
        <Link to="/registro-cliente" onClick={closeNavigation} className={`site-nav-link${location.pathname === '/registro-cliente' ? ' is-active' : ''}`}>Registro</Link>
      </nav>
      <div className="site-header-actions">
        <AnimatedThemeToggler theme={theme} onThemeChange={onThemeChange} className="site-theme-toggle" aria-label={`Cambiar a modo ${theme === 'dark' ? 'claro' : 'oscuro'}`}><span className="site-theme-toggle-icons" aria-hidden="true"><Sun className="theme-sun" size={17}/><Moon className="theme-moon" size={17}/></span></AnimatedThemeToggler>
        <Link className="site-admin-access" to="/panel" onClick={closeNavigation} aria-label={user ? 'Abrir el panel de administración' : 'Iniciar sesión para ingresar al panel de administración'} title={user ? 'Abrir panel de administración' : 'Ingresar al panel de administración'}>
          <AdminAccessIcon size={16} strokeWidth={2.1} aria-hidden="true" />
          <span>{user ? 'Abrir panel' : 'Ingresar'}</span>
          <ArrowUpRight className="site-admin-access-arrow" size={14} aria-hidden="true" />
        </Link>
        <Link className="site-quote-button vc-shimmer-button" to="/cotizador" onClick={closeNavigation}><span className="quote-label-wide">Solicitar cotización</span><span className="quote-label-short">Cotizar</span><ArrowUpRight size={16} aria-hidden="true" /></Link>
        {user&&<span className="site-session-avatar" title={`Sesión activa: ${userDisplayName}`}><Avatar name={userDisplayName} src={userAvatar} size="sm" badge={userAvatar?<span className="vc-google-avatar-mark">G</span>:undefined}/></span>}
      </div>
      {openMenu === 'services' && <div className="site-mega-panel" id="site-services-panel"><div className="site-panel-toolbar"><span>Nuestros servicios</span><button type="button" onClick={closeAndRestoreFocus} aria-label="Cerrar nuestros servicios">Cerrar <span aria-hidden="true">×</span></button></div>
        <div className="site-mega-intro"><span className="site-mega-kicker">LO QUE HACEMOS <i/></span><h2>De la idea<br/>a lo tangible<span>.</span></h2><p>Explora lo que podemos crear para tu marca, tu espacio o tu próximo proyecto.</p><Link to="/servicios" onClick={closeNavigation}>Explorar todos los servicios <ArrowUpRight size={16} aria-hidden="true" /></Link><Link to="/soluciones" onClick={closeNavigation}>Branding por espacio y catálogo <ArrowUpRight size={16} aria-hidden="true" /></Link></div>
        <div className="site-mega-content"><span className="site-mega-label">ELIGE UNA ESPECIALIDAD</span><div className="site-mega-services">{services.map((service) => { const Icon = serviceIcons[service.id] || Sparkles; return <Link key={service.id} to={`/servicios/${service.id}`} onClick={closeNavigation} className={location.pathname === `/servicios/${service.id}` ? 'is-active' : ''}><span className="site-mega-icon"><Icon size={19} aria-hidden="true" /></span><span><strong>{service.name}</strong><small>{service.description}</small></span><ArrowUpRight className="site-mega-arrow" size={17} aria-hidden="true" /></Link>; })}</div></div>
      </div>}
      {openMenu === 'explore' && <div className="site-mega-panel site-explore-panel" id="site-explore-panel" role="region" aria-label="Explorar Visual Corp"><div className="site-panel-toolbar"><span>Explorar Visual Corp</span><button type="button" onClick={closeAndRestoreFocus} aria-label="Cerrar explorar visual corp">Cerrar <span aria-hidden="true">×</span></button></div>
        <div className="site-mega-intro"><span className="site-mega-kicker">IDEAS, PROYECTOS Y NOVEDADES <i/></span><h2>Encuentra<br/>inspiración<span>.</span></h2><p>Recorre nuestras soluciones, trabajos y contenidos, o encuentra promociones vigentes.</p><Link to="/soluciones" onClick={closeNavigation}>Ver soluciones <ArrowUpRight size={16} aria-hidden="true" /></Link></div>
        <div className="site-explore-links">
          {showProducts && <Link to="/productos" onClick={closeNavigation} className={location.pathname.startsWith('/productos') ? 'is-active' : ''}><span className="site-explore-icon"><Store size={19} aria-hidden="true"/></span><span><strong>Productos</strong><small>Catálogo y cotización para el equipo.</small></span><ArrowUpRight size={17} aria-hidden="true"/></Link>}
          <Link to="/soluciones" onClick={closeNavigation} className={location.pathname.startsWith('/soluciones') ? 'is-active' : ''}><span className="site-explore-icon"><PanelsTopLeft size={19} aria-hidden="true"/></span><span><strong>Soluciones</strong><small>Ideas para marcas, espacios y negocios.</small></span><ArrowUpRight size={17} aria-hidden="true"/></Link>
          <Link to="/herramientas" onClick={closeNavigation} className={location.pathname.startsWith('/herramientas') ? 'is-active' : ''}><span className="site-explore-icon"><Sparkles size={19} aria-hidden="true"/></span><span><strong>Herramientas gratis</strong><small>Probador de logo, generador QR y verificador DPI.</small></span><ArrowUpRight size={17} aria-hidden="true"/></Link>
          <Link to="/juego" onClick={closeNavigation}><span className="site-explore-icon"><Gamepad2 size={19} aria-hidden="true"/></span><span><strong>Prisma Rush</strong><small>Juega y supera tu récord en la pista de neón.</small></span><ArrowUpRight size={17} aria-hidden="true"/></Link>
          <Link to="/portafolio" onClick={closeNavigation} className={location.pathname.startsWith('/portafolio') ? 'is-active' : ''}><span className="site-explore-icon"><ScanLine size={19} aria-hidden="true"/></span><span><strong>Portafolio</strong><small>Proyectos realizados para nuestros clientes.</small></span><ArrowUpRight size={17} aria-hidden="true"/></Link>
          <Link to="/publicaciones" onClick={closeNavigation} className={location.pathname.startsWith('/publicaciones') ? 'is-active' : ''}><span className="site-explore-icon"><Globe2 size={19} aria-hidden="true"/></span><span><strong>Publicaciones</strong><small>Campañas, ideas y contenido de marca.</small></span><ArrowUpRight size={17} aria-hidden="true"/></Link>
          <Link to="/blog" onClick={closeNavigation} className={location.pathname.startsWith('/blog') ? 'is-active' : ''}><span className="site-explore-icon"><Sparkles size={19} aria-hidden="true"/></span><span><strong>Blog</strong><small>Consejos, tendencias y novedades.</small></span><ArrowUpRight size={17} aria-hidden="true"/></Link>
          <Link to="/tienda/promociones" onClick={closeNavigation} className={location.pathname.startsWith('/tienda/promociones') ? 'is-active' : ''}><span className="site-explore-icon"><Store size={19} aria-hidden="true"/></span><span><strong>Promociones</strong><small>Ofertas y sorteos de la tienda.</small></span><ArrowUpRight size={17} aria-hidden="true"/></Link>
        </div>
      </div>}
      {openMenu === 'company' && <div className="site-mega-panel site-company-panel" id="site-company-panel" role="region" aria-label="La empresa"><div className="site-panel-toolbar"><span>La empresa</span><button type="button" onClick={closeAndRestoreFocus} aria-label="Cerrar la empresa">Cerrar <span aria-hidden="true">×</span></button></div><div className="site-mega-intro"><span className="site-mega-kicker">VISUAL CORP <i/></span><h2>Conoce<br/>nuestro mundo<span>.</span></h2><p>Una mirada a quiénes somos y cómo damos forma a cada proyecto.</p><Link to="/contacto" onClick={closeNavigation}>Conversemos <ArrowUpRight size={16} aria-hidden="true" /></Link></div><div className="site-company-links"><Link to="/nosotros" onClick={closeNavigation}><span className="site-company-number">01</span><strong>Quiénes somos</strong><small>La marca, el equipo y lo que nos mueve.</small><ArrowUpRight size={20} aria-hidden="true" /></Link><Link to="/como-trabajamos" onClick={closeNavigation}><span className="site-company-number">02</span><strong>Cómo trabajamos</strong><small>Del primer contacto a la producción.</small><ArrowUpRight size={20} aria-hidden="true" /></Link><Link to="/contacto" onClick={closeNavigation}><span className="site-company-number">03</span><strong>Contacto</strong><small>Hablemos de tu próximo proyecto.</small><ArrowUpRight size={20} aria-hidden="true" /></Link><Link to="/registro-cliente" onClick={closeNavigation}><span className="site-company-number">04</span><strong>Registro de clientes</strong><small>Deja tus datos para facturación y pedidos.</small><ArrowUpRight size={20} aria-hidden="true" /></Link></div></div>}
    </div>
  </header>
  <MobileBottomNavigation services={services} publicRoutes={showProducts ? ['/productos', ...publicRoutes] : publicRoutes}/>
  </>;
}

function SiteFooter({ theme }: { theme: 'light' | 'dark' }) {
  const { data } = useWorkspace();
  const services = data.services.filter((service) => service.enabled);
  return <footer className="site-footer" aria-label="Pie de página">
    <div className="footer-shell">
      <FooterParticles theme={theme} />
      <div className="footer-topline">
        <span><i aria-hidden="true"/> VISUAL CORP <b>·</b> {data.settings.location.toUpperCase()}</span>
        <span className="footer-topline-promise">IDEAS QUE TOMAN FORMA <Sparkles size={13} aria-hidden="true"/></span>
      </div>
      <div className="site-footer-main">
        <div className="footer-brand-column">
          <BrandLink footer theme={theme} />
          <p>Ideas, producción y comunicación para que tu marca ocupe su espacio.</p>
          <span className="footer-location"><Globe2 size={15} aria-hidden="true"/>{data.settings.location}</span>
        </div>
        <nav className="footer-link-column" aria-label="Explorar">
          <b>Explorar</b>
          <Link to="/">Inicio</Link><Link to="/soluciones">Soluciones y espacios</Link><Link to="/herramientas">Herramientas gratis</Link><Link to="/nosotros">La empresa</Link><Link to="/como-trabajamos">Cómo trabajamos</Link>
          <Link to="/portafolio">Portafolio</Link><Link to="/publicaciones">Publicaciones</Link><Link to="/blog">Blog</Link>
          <Link to="/tienda">Tienda</Link><Link className="footer-sub-link" to="/tienda/promociones">Promociones y sorteos</Link><Link to="/pagos">Medios de pago</Link><Link to="/registro-cliente">Registro de clientes</Link><Link to="/contacto">Contacto</Link>
        </nav>
        <nav className="footer-link-column" aria-label="Servicios">
          <b>Servicios</b>
          {services.slice(0, 5).map((service) => <Link key={service.id} to={`/servicios/${service.id}`}>{service.name}</Link>)}
          <Link className="footer-all-services" to="/servicios">Ver todos <ArrowUpRight size={13} aria-hidden="true"/></Link>
        </nav>
        <div className="footer-contact-column">
          <b>Canales directos</b>
          <p>Cuéntanos qué necesitas y revisaremos contigo el siguiente paso.</p>
          <div className="footer-social-links">
            {socialLinks(data.settings).map((social) => <a key={social.platform} href={social.href} target="_blank" rel="noopener noreferrer"><SocialMark platform={social.platform}/><span>{social.label}<small>{social.detail}</small></span><ArrowUpRight size={14} aria-hidden="true"/></a>)}
            {[{ phone: data.settings.contactPhone, label: 'WhatsApp principal' }, { phone: data.settings.whatsappSecondary, label: 'WhatsApp alternativo' }].filter((contact) => String(contact.phone || '').trim()).map((contact) => <a key={contact.label} href={whatsappHref(contact.phone)} target="_blank" rel="noopener noreferrer"><MessageCircle size={16} aria-hidden="true"/><span>{contact.label}<small>{contact.phone}</small></span><ArrowUpRight size={14} aria-hidden="true"/></a>)}
          </div>
        </div>
      </div>
      <div className="footer-cta-strip">
        <div className="footer-cta-copy"><span>HAGAMOS ESPACIO PARA TU PRÓXIMA IDEA</span><strong>¿Tienes una idea en mente?</strong></div>
        <Link className="footer-cta-link" to="/cotizador"><span>Hablemos de tu proyecto</span><ArrowUpRight size={18} aria-hidden="true"/></Link>
      </div>
      <div className="site-footer-bottom">
        <span>© {new Date().getFullYear()} Visual Corp · {data.settings.location}</span>
        <Link to="/contacto">Contacto</Link>
      </div>
    </div>
  </footer>;
}

export function PublicSiteLayout({ publicRoutes }: { publicRoutes: string[] }) {
  const location = useLocation();
  const initialPath = useRef(location.pathname);
  const hasNavigated = useRef(false);
  useEffect(() => {
    if (location.pathname !== initialPath.current) hasNavigated.current = true;
  }, [location.pathname]);
  const [theme, setTheme] = useState<'light' | 'dark'>(() => {
    try { return localStorage.getItem('visualcorp-public-theme-v1') === 'light' ? 'light' : 'dark'; } catch { return 'dark'; }
  });
  const changeTheme = (nextTheme) => {
    setTheme(nextTheme);
    try { localStorage.setItem('visualcorp-public-theme-v1', nextTheme); } catch { /* Storage may be unavailable in private contexts. */ }
    document.documentElement.dataset.publicTheme = nextTheme;
  };
  useEffect(() => { document.documentElement.dataset.publicTheme = theme; }, [theme]);
  useEffect(() => {
    if (!location.hash) window.scrollTo(0, 0);
  }, [location.pathname]);
  return (
    <div className="public-site">
      <a className="site-skip-link" href="#main-content">Saltar al contenido principal</a>
      <ScrollProgress />
      <PublicSiteContextMenu />
      <SiteHeader theme={theme} onThemeChange={changeTheme} publicRoutes={publicRoutes} />
      <main id="main-content" className="site-main" tabIndex={-1}>
        <div key={location.pathname} className="vc-route-frame" data-route-enter={hasNavigated.current || location.pathname !== initialPath.current || undefined}>
          <Outlet />
        </div>
      </main>
      <SiteFooter theme={theme} />
    </div>
  );
}

function Eyebrow({ children, light = false }) { return <span className={`site-eyebrow${light ? ' light' : ''}`}><i/>{children}</span>; }

function SectionTitle({ eyebrow, title, description, light = false }) {
  return <div className={`site-section-title${light ? ' light' : ''}`}><div><Eyebrow light={light}>{eyebrow}</Eyebrow><h2>{title}</h2></div>{description && <p>{description}</p>}</div>;
}

export function ServiceCard({ service, index = 0, previewOnly = false }: {
  service: any;
  index?: number;
  previewOnly?: boolean;
}) {
  const info = familyInfo(service.id);
  const Icon = serviceIcons[service.id] || Sparkles;
  const examples = serviceDeliverableTags[service.id as PublicServiceId] || [];
  const card = <ShadcnCard className="site-service-card vc-magic-card" onPointerMove={updateSpotlight} onPointerLeave={clearSpotlight}>
    <SpotlightLayer/>
    <div className="site-service-card-topline"><span className="site-service-index">{info?.mark || String(index + 1).padStart(2, '0')}</span><span className="site-service-icon"><Icon size={20} aria-hidden="true"/></span></div>
    <div className="site-service-card-3d-wrap"><Title3D serviceId={service.id as PublicServiceId} variant="badge" maxWidth={180} showAura={false} interactive={false} /></div>
    <h3>{service.name}</h3>
    <p>{service.description}</p>
    {examples.length > 0 && <><span className="site-service-tags-label">Ejemplos de piezas</span><ul className="site-service-tags" aria-label={`Ejemplos de piezas para ${service.name}`}>{examples.map((tag) => <li key={tag}>{tag}</li>)}</ul></>}
    <span className="site-card-link">Explorar servicio <ArrowUpRight size={15}/></span>
  </ShadcnCard>;
  if (previewOnly) {
    return <div className="site-service-card-link is-preview" aria-label={`Vista previa de ${service.name}`}>{card}</div>;
  }
  return <ViewTransitionLink className="site-service-card-link" to={`/servicios/${service.id}`} transitionType="nav-forward">{card}</ViewTransitionLink>;
}

type LeadFormFields = {
  name: string;
  phone: string;
  company: string;
  email: string;
  service: string;
  details: string;
};

type StoredLeadFormDraft = LeadFormFields & { savedAt?: number };

function readLeadSessionDraft(storageKey: string): StoredLeadFormDraft | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw = window.sessionStorage.getItem(storageKey);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<StoredLeadFormDraft>;
    if (!parsed || typeof parsed !== 'object') return null;
    const restored: StoredLeadFormDraft = {
      name: typeof parsed.name === 'string' ? parsed.name : '',
      phone: typeof parsed.phone === 'string' ? parsed.phone : '',
      company: typeof parsed.company === 'string' ? parsed.company : '',
      email: typeof parsed.email === 'string' ? parsed.email : '',
      service: typeof parsed.service === 'string' ? parsed.service : '',
      details: typeof parsed.details === 'string' ? parsed.details : '',
      savedAt: typeof parsed.savedAt === 'number' ? parsed.savedAt : undefined,
    };
    const hasContent = Boolean(
      restored.name.trim() ||
      restored.phone.trim() ||
      restored.company.trim() ||
      restored.email.trim() ||
      restored.details.trim()
    );
    return hasContent ? restored : null;
  } catch {
    return null;
  }
}

function writeLeadSessionDraft(storageKey: string, fields: LeadFormFields) {
  if (typeof window === 'undefined') return;
  const hasContent = Boolean(
    fields.name.trim() ||
    fields.phone.trim() ||
    fields.company.trim() ||
    fields.email.trim() ||
    fields.details.trim()
  );
  try {
    if (!hasContent) {
      window.sessionStorage.removeItem(storageKey);
      return;
    }
    window.sessionStorage.setItem(storageKey, JSON.stringify({ ...fields, savedAt: Date.now() }));
  } catch {
    // Ignore sessionStorage availability or quota failures.
  }
}

function clearLeadSessionDraft(storageKey: string) {
  if (typeof window === 'undefined') return;
  try {
    window.sessionStorage.removeItem(storageKey);
  } catch {
    // Ignore sessionStorage removal failures.
  }
}

function LeadForm({
  variant = 'contact',
  initialService = '',
  quoteData = null,
  selectedService = undefined,
  onServiceChange = undefined,
  onQuoteValidationError = undefined,
  draftStorageKey = '',
  onSubmitSuccess = undefined,
}: {
  variant?: 'contact' | 'quote';
  initialService?: string;
  quoteData?: QuoteDraft | null;
  selectedService?: string;
  onServiceChange?: (value: string) => void;
  onQuoteValidationError?: (message: string) => void;
  draftStorageKey?: string;
  onSubmitSuccess?: () => void;
}) {
  const { data, add } = useWorkspace();
  const storageKey = useMemo(
    () => `vc-public-lead-draft:${variant}:${draftStorageKey || 'default'}`,
    [variant, draftStorageKey]
  );
  const initialRestored = useMemo(() => readLeadSessionDraft(storageKey), [storageKey]);
  const [form, setForm] = useState<LeadFormFields>(() => {
    if (initialRestored) {
      return {
        name: initialRestored.name,
        phone: initialRestored.phone,
        company: initialRestored.company,
        email: initialRestored.email,
        service: initialService || initialRestored.service,
        details: initialRestored.details,
      };
    }
    return { name: '', phone: '', company: '', email: '', service: initialService, details: '' };
  });
  const [recoveredDraft, setRecoveredDraft] = useState(() => Boolean(initialRestored));
  const [sent, setSent] = useState(false);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState('');
  const reportQuoteValidationError = (message: string, fieldId = '') => {
    if (onQuoteValidationError) {
      setError('');
      onQuoteValidationError(message);
    } else {
      setError(message);
    }
    if (fieldId) document.getElementById(fieldId)?.focus();
  };
  useEffect(() => setForm((current) => ({ ...current, service: initialService || current.service })), [initialService]);
  useEffect(() => { if (selectedService !== undefined) setForm((current) => ({ ...current, service: selectedService })); }, [selectedService]);
  useEffect(() => {
    if (sent) return;
    writeLeadSessionDraft(storageKey, form);
  }, [storageKey, form, sent]);
  const clearDraft = () => {
    clearLeadSessionDraft(storageKey);
    setRecoveredDraft(false);
    setError('');
    setForm({ name: '', phone: '', company: '', email: '', service: initialService, details: '' });
  };
  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (sending) return;
    if (!form.name.trim()) {
      setSent(false);
      setError('Ingresa tu nombre para poder responderte.');
      document.getElementById('lead-form-name')?.focus();
      return;
    }
    if (!form.phone.trim()) {
      setSent(false);
      setError('Ingresa un teléfono o WhatsApp de contacto.');
      document.getElementById('lead-form-phone')?.focus();
      return;
    }
    const trimmedEmail = form.email.trim();
    if (trimmedEmail && !/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(trimmedEmail)) {
      setSent(false);
      setError('Revisa el formato del correo electrónico o déjalo vacío.');
      document.getElementById('lead-form-email')?.focus();
      return;
    }
    const requestService = variant === 'quote' && quoteData?.service ? quoteData.service : selectedService ?? form.service;
    const sourceChannel: StorefrontQuoteSourceChannel = quoteData?.sourceChannel || 'quote_page';
    const normalizedQuoteData = quoteData ? { ...quoteData, sourceChannel } : null;
    const quotePayload = variant === 'quote'
      ? {
          details: form.details.trim(),
          service: requestService,
          sourceChannel,
          request: normalizedQuoteData,
        }
      : {};
    if (variant === 'quote') {
      const items = quoteData?.items || [];
      const missingService = items.find((item) => !item.service.trim());
      const missingProject = items.find((item) => !item.project.trim());
      if (!quoteData?.service || !items.length || missingService || missingProject) {
        const message = 'Completa la familia de servicio y el nombre de cada artículo antes de continuar.';
        const missingItem = missingService || missingProject || items[0];
        const fieldId = missingService ? `quote-item-service-${missingService.id}`
          : missingProject ? `quote-item-project-${missingProject.id}`
            : `quote-item-service-${missingItem.id}`;
        reportQuoteValidationError(message, fieldId);
        return;
      }
      const itemMissingGrommetSize = items.find((item) => item.grommets && !item.grommetSize);
      if (itemMissingGrommetSize) {
        reportQuoteValidationError('Selecciona el tamaño de los ojales o desactiva esa opción en el artículo correspondiente.', `quote-item-grommet-${itemMissingGrommetSize.id}`);
        return;
      }
      if (quoteData.installation && !quoteData.installationLocation?.locationUnknown && !quoteData.installationLocation?.address.trim()) {
        reportQuoteValidationError('Indica el lugar de instalación o marca que aún no lo conoces.', 'quote-installation-address');
        return;
      }
      const mapsUrl = quoteData.installationLocation?.mapsUrl.trim() || '';
      if (mapsUrl && !isGoogleMapsUrl(mapsUrl)) {
        reportQuoteValidationError('El enlace del pin debe ser un enlace HTTPS válido de Google Maps.', 'quote-installation-maps-url');
        return;
      }
      const requestBytes = new TextEncoder().encode(JSON.stringify(quotePayload)).length;
      if (requestBytes > 19000) {
        reportQuoteValidationError('La solicitud es demasiado extensa para guardarse. Reduce texto o artículos y vuelve a intentar.');
        return;
      }
    }
    setSending(true);
    setError('');
    try {
      if (supabaseConfigured) {
        const { error: requestError } = await supabase.from('public_requests').insert({
          request_type: variant === 'quote' ? 'quote' : 'contact',
          name: form.name.trim(),
          phone: form.phone.trim(),
          company: form.company.trim(),
          email: trimmedEmail,
          service: requestService,
          message: form.details.trim(),
          quote_data: variant === 'quote' ? quotePayload : {},
        });
        if (requestError) throw requestError;
      } else if (import.meta.env.PROD) {
        throw new Error('El formulario todavía no está conectado. Escríbenos por WhatsApp.');
      } else {
        add('leads', {
          ...form,
          email: trimmedEmail,
          service: requestService,
          quoteData: normalizedQuoteData,
          source: variant === 'quote' ? 'Cotizador público' : 'Sitio web',
          stage: 'Nuevo',
          notes: '',
          campaignId: '',
        });
      }
      clearLeadSessionDraft(storageKey);
      setRecoveredDraft(false);
      setForm({ name: '', phone: '', company: '', email: '', service: initialService, details: '' });
      setSent(true);
      onSubmitSuccess?.();
    } catch (cause: any) {
      setError(cause?.message || 'No se pudo enviar la solicitud. Intenta nuevamente o escríbenos por WhatsApp.');
    } finally {
      setSending(false);
    }
  };
  const services = data.services.filter((service) => service.enabled);
  const serviceOptions = useMemo(() => [
    { value: '', label: 'Selecciona una familia de trabajo' },
    ...((selectedService ?? form.service) === multiProductQuoteService ? [{ value: multiProductQuoteService, label: multiProductQuoteService }] : []),
    ...services.map((service) => ({ value: service.name, label: service.name, description: service.description })),
  ], [services, selectedService, form.service]);

  return (
    <form className={`site-lead-form${variant === 'contact' ? ' contact-form' : ''}`} onSubmit={submit}>
      <div className="site-form-title">
        {variant === 'contact' ? (
          <div>
            <span className="contact-form-kicker">CUÉNTANOS TU IDEA</span>
            <b>Empecemos por lo esencial.</b>
          </div>
        ) : (
          <b>Detalles del proyecto</b>
        )}
        <small>Los campos con * son necesarios.</small>
      </div>

      {recoveredDraft && !sent && (
        <div
          role="status"
          style={{
            display: 'flex',
            flexWrap: 'wrap',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: 8,
            padding: '8px 12px',
            borderRadius: 12,
            border: '1px solid rgba(116, 19, 111, 0.25)',
            background: 'rgba(116, 19, 111, 0.08)',
            fontSize: 12.5,
          }}
        >
          <span>Recuperamos los datos que estabas escribiendo.</span>
          <button
            type="button"
            onClick={clearDraft}
            style={{
              border: 0,
              background: 'transparent',
              color: 'inherit',
              fontWeight: 650,
              textDecoration: 'underline',
              cursor: 'pointer',
              padding: 0,
              fontSize: 12,
            }}
          >
            Limpiar borrador
          </button>
        </div>
      )}

      {sent && (
        <FeedbackAlert type="success">
          Solicitud registrada. Gracias por escribirnos.
        </FeedbackAlert>
      )}

      {error && (
        <FeedbackAlert
          type="error"
          action={
            <a href={whatsappHref(data.settings.contactPhone)} target="_blank" rel="noreferrer" style={{ display: 'inline-flex', alignItems: 'center', gap: 4, fontWeight: 600, color: 'inherit' }}>
              WhatsApp <ArrowUpRight size={13} />
            </a>
          }
        >
          {error}
        </FeedbackAlert>
      )}

      <div className="site-form-row">
        <FloatInput
          id="lead-form-name"
          label="Nombre"
          required
          autoComplete="name"
          value={form.name}
          onChange={(event) => {
            setSent(false);
            setForm({ ...form, name: event.target.value });
          }}
        />
        <FloatInput
          id="lead-form-phone"
          label="Teléfono o WhatsApp"
          required
          type="tel"
          autoComplete="tel"
          inputMode="tel"
          value={form.phone}
          onChange={(event) => {
            setSent(false);
            setForm({ ...form, phone: event.target.value });
          }}
        />
      </div>

      <div className="site-form-row">
        <FloatInput
          id="lead-form-company"
          label="Negocio (opcional)"
          value={form.company}
          onChange={(event) => {
            setSent(false);
            setForm({ ...form, company: event.target.value });
          }}
        />
        <FloatInput
          id="lead-form-email"
          label="Correo electrónico (opcional)"
          type="email"
          autoComplete="email"
          value={form.email}
          onChange={(event) => {
            setSent(false);
            setForm({ ...form, email: event.target.value });
          }}
        />
      </div>

      {variant !== 'quote' && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
          <span style={{ fontSize: 12.5, fontWeight: 550, color: 'inherit', opacity: 0.85 }}>¿Qué necesitas?</span>
          <SelectDropdown
            ariaLabel="Selecciona una familia de trabajo"
            size="form"
            fullWidth
            value={selectedService ?? form.service}
            options={serviceOptions}
            onChange={(val) => {
              setForm({ ...form, service: val });
              onServiceChange?.(val);
            }}
          />
        </div>
      )}

      <FloatTextarea
        label={variant === 'quote' ? (quoteData ? 'Detalles adicionales (opcional)' : 'Describe tu proyecto') : 'Cuéntanos un poco más'}
        required={variant === 'quote' && !quoteData}
        rows={variant === 'quote' ? 4 : 3}
        value={form.details}
        maxChars={1800}
        onChange={(event) => setForm({ ...form, details: event.target.value })}
      />

      <button className="site-primary-button form-submit" type="submit" disabled={sending}>
        {sending ? 'Enviando…' : variant === 'quote' ? 'Enviar solicitud' : 'Enviar a Visual Corp'}
        <ArrowUpRight size={17} />
      </button>

      <small className="site-form-note">
        {variant === 'quote'
          ? 'La dirección y el pin se comparten con Visual Corp para revisar la instalación. No incluyas claves ni datos sensibles.'
          : 'Usaremos estos datos para responder tu solicitud. No incluyas información sensible.'}
      </small>
    </form>
  );
}

export { PublicHomePage } from './HomePage';

export function ServicesIndexPage() {
  const { data } = useWorkspace();
  const services = data.services.filter((service) => service.enabled);
  return <DirectionalViewTransition><div><SiteTitle>Servicios</SiteTitle><PageHero ambientVideo="aurora" eyebrow="LO QUE HACEMOS" title={<>Ideas que encuentran<br/>su forma.</>} description="Explora las familias de trabajo de Visual Corp. Cada proyecto empieza con una conversación sobre lo que necesitas." primary={{ label: 'Cuéntanos tu proyecto', to: '/cotizador' }} secondary={{ label: 'Ver soluciones por espacio', to: '/soluciones' }}/><section className="site-page-section site-services-index" aria-labelledby="site-services-index-title">
    <div className="site-services-index-heading"><div><Eyebrow>FAMILIAS DE TRABAJO</Eyebrow><h2 id="site-services-index-title">Compara las familias.</h2></div><p>Revisa ejemplos de piezas y entra a la ficha que mejor se relaciona con tu idea.</p></div>
    <AnimatedList className="site-services-grid" stagger={0.075}>{services.map((service, index) => <ServiceCard key={service.id} service={service} index={index}/>)}</AnimatedList>
    <p className="site-service-note">Cada solicitud se revisa según su alcance. Materiales, disponibilidad, valores y tiempos se confirman para cada proyecto.</p>
    <div className="site-services-next-step heroui-services-card card card--tertiary" data-slot="card">
      <div className="card__header" data-slot="card-header">
        <h3 className="card__title" data-slot="card-title">EL SIGUIENTE PASO</h3>
        <p className="card__description" data-slot="card-description">Comparte los detalles de tu proyecto para iniciar la solicitud.</p>
      </div>
      <div className="card__footer" data-slot="card-footer"><Link className="site-primary-button" to="/cotizador">Cuéntanos tu proyecto <ArrowUpRight size={16} aria-hidden="true"/></Link></div>
      <BorderBeam label="Luz de borde para el siguiente paso" size={72} duration={8} colorFrom="#009ee2" colorTo="#e5007e" className="services-next-step-beam" />
    </div>
  </section><EnvironmentBrandingMatrix/><StrategicBenefitsGrid/><PanoramicCategoryStrips/><Callout data={data}/></div></DirectionalViewTransition>;
}

export function SolutionsIndexPage() {
  return <><SiteTitle>Soluciones por espacio</SiteTitle><PageHero ambientVideo="aurora" eyebrow="SOLUCIONES POR ESPACIO" title={<>Ideas de marca<br/>para cada espacio.</>} description="Explora referencias de piezas gráficas y señalización que podrías consultar según el espacio donde interactúas con tus clientes." primary={{ label: 'Ver servicios', to: '/servicios' }} secondary={{ label: 'Preparar mi cotización', to: '/cotizador' }}/><BrandBeforeAfterShowcase/><EnvironmentBrandingMatrix/><PanoramicCategoryStrips/></>;
}

export function ServiceDetailPage() {
  const { slug } = useParams();
  const { data } = useWorkspace();
  const service = data.services.find((item) => item.id === slug);
  const details = familyInfo(slug);
  if (!service?.enabled) return <PageNotFound title="Este servicio no está disponible"/>;
  const page = details ? serviceDetailContent[details.id] : undefined;
  const serviceId = service.id as PublicServiceId;
  const keycapColor = getServiceKeycapColor(serviceId);
  const quoteUrl = `/cotizador?servicio=${encodeURIComponent(service.name)}`;
  const isLocalSignagePage = service.id === 'rotulos';
  const relatedIds: string[] = page?.relatedServices || [];
  const relatedServices = data.services.filter((item) => item.enabled && relatedIds.includes(item.id)).sort((a, b) => relatedIds.indexOf(a.id) - relatedIds.indexOf(b.id));
  return <DirectionalViewTransition><article className={`service-detail-page service-detail-${service.id}`}>
      {isLocalSignagePage
        ? <><PageMeta title="Rótulos luminosos y letras corpóreas en Milagro" description={ROTULOS_LOCAL_DESCRIPTION} path="/servicios/rotulos" image={ROTULOS_LOCAL_IMAGE_URL}/><StructuredData id="visualcorp-local-signage-schema" data={ROTULOS_LOCAL_SCHEMA}/></>
        : <SiteTitle>{service.name}</SiteTitle>}
      <header className="service-detail-hero">
        <nav className="service-detail-breadcrumbs" aria-label="Ruta de navegación"><ViewTransitionLink to="/" transitionType="nav-back">Inicio</ViewTransitionLink><ChevronRight size={14} aria-hidden="true"/><ViewTransitionLink to="/servicios" transitionType="nav-back">Servicios</ViewTransitionLink><ChevronRight size={14} aria-hidden="true"/><span aria-current="page">{service.name}</span></nav>
        <div className="service-detail-hero-grid"><div className="service-detail-hero-copy"><Eyebrow light>{`SERVICIOS · ${details?.mark || ''}`}</Eyebrow><div className="service-detail-title-3d-wrapper"><Title3D serviceId={service.id as PublicServiceId} variant="hero" priority/>{isLocalSignagePage ? <h1 className="service-detail-local-heading">{page?.headline || service.name}</h1> : <h1 className="sr-only">{service.name}</h1>}</div>{!isLocalSignagePage && <p className="service-detail-hero-description">{page?.headline || service.description}</p>}<p className="service-detail-hero-intro">{page?.introduction || serviceProjectPrompts[service.id] || 'Cuéntanos qué necesitas y revisaremos contigo los detalles del proyecto.'}</p><div className="service-detail-actions"><Link className="site-primary-button" to={quoteUrl}>Preparar mi cotización <ArrowUpRight size={16}/></Link><a className="site-secondary-button" href="#orientar-proyecto">¿Qué información compartir? <ArrowDownRight size={16}/></a>{(['textil', 'rotulos', 'eventos'] as string[]).includes(service.id) && <CreativeToolLink base={service.id === 'textil' ? 'camiseta' : service.id === 'rotulos' ? 'rotulo' : 'rollup'} returnTo={`/servicios/${service.id}`} label="Probar un mockup"/>}</div><span className="service-detail-hero-footnote"><Check size={14}/> Revisaremos contigo los detalles antes de confirmar tu solicitud.</span></div>
          <div className="service-detail-visual" style={{ '--detail-accent': keycapColor } as React.CSSProperties} aria-hidden="true"><div className="service-detail-visual-orbit"/><span className="service-detail-visual-number">{details?.mark || 'VC'}</span><ServiceKeycap serviceId={serviceId} className="service-detail-keycap-stage" interactive followPointerOutside/><span className="service-detail-visual-label"><i/> IDEAS QUE TOMAN FORMA</span></div>
        </div>
      </header>
      <section className="service-detail-brief service-detail-section" id="orientar-proyecto" tabIndex={-1} aria-labelledby="service-detail-brief-title"><div className="service-detail-brief-heading"><Eyebrow>PARA EMPEZAR</Eyebrow><h2 id="service-detail-brief-title">Cuéntanos un poco<br/>sobre tu idea.</h2><p>{serviceProjectPrompts[service.id] || 'Comparte el objetivo, el espacio o la necesidad que quieres resolver.'}</p><span>{page?.preparation}</span></div><div className="service-detail-checklist">{(page?.checklist || ['El objetivo que quieres conseguir', 'Las medidas o cantidad aproximadas, si las conoces', 'Una foto, diseño o referencia, si la tienes']).map((item, index) => <div key={item}><span>{String(index + 1).padStart(2, '0')}</span><p>{item}</p><Check size={17} aria-hidden="true"/></div>)}<Link className="site-primary-button" to={quoteUrl}>Continuar al cotizador <ArrowUpRight size={16} aria-hidden="true"/></Link></div></section>
      <section className="service-detail-situations service-detail-section" aria-labelledby="service-detail-intro-title"><div className="service-detail-situations-heading"><div><Eyebrow light>UNA FAMILIA, MUCHAS POSIBILIDADES</Eyebrow><h2 id="service-detail-intro-title">¿Para qué lo tienes<br/>en mente?</h2></div><p>Estas situaciones pueden ayudarte a ubicar tu idea. Cuéntanos qué resultado quieres conseguir; juntas revisaremos la pieza y los detalles que apliquen a tu proyecto.</p></div>{(page?.situations || [service.description, 'Comparte el objetivo que quieres alcanzar', 'Cuéntanos dónde se usará tu proyecto']).map((situation, index) => <article key={situation}><span>{String(index + 1).padStart(2, '0')}</span><Sparkles size={20} aria-hidden="true"/><h3>{situation}</h3><i aria-hidden="true"/></article>)}</section>
      <ServiceVisualShowcase serviceId={service.id as PublicServiceId} serviceName={service.name}/>
      {isLocalSignagePage && <section className="service-detail-case service-detail-section" aria-labelledby="service-detail-case-title"><div className="service-detail-case-image"><img src="/images/cases/d-snack-bar-corporeo.jpg" alt="Letrero corpóreo luminoso de esquina realizado para d Snack Bar, con letras iluminadas y doble contorno de luz" width="738" height="300" loading="lazy"/><span>PROYECTO REAL · MILAGRO</span></div><div className="service-detail-case-copy"><span className="service-detail-kicker">UN CASO DE VISUAL CORP</span><h2 id="service-detail-case-title">Corpóreo con luz para d Snack Bar</h2><p>El letrero integra el nombre del local y un doble contorno luminoso que acompaña su frente de esquina. Una referencia real para conversar sobre cómo presentar tu negocio.</p><a className="site-primary-button" href={ROTULOS_LOCAL_WHATSAPP_URL} target="_blank" rel="noopener noreferrer">Consultar una idea por WhatsApp <MessageCircle size={17}/></a><small>Para orientar la conversación: comparte ciudad o sector, una foto del espacio, medidas aproximadas, logotipo o texto y fecha ideal. El formato, alcance, valores y tiempos se confirman al revisar cada proyecto.</small></div></section>}
      {relatedServices.length > 0 && <section className="service-detail-related service-detail-section" aria-labelledby="service-detail-related-title"><div className="service-detail-related-heading"><div><span className="service-detail-kicker">SIGUE EXPLORANDO</span><h2 id="service-detail-related-title">Tu proyecto puede<br/>tomar otra forma.</h2></div><Link to="/servicios">Ver todas las familias <ArrowRight size={16}/></Link></div><div className="service-detail-related-grid">{relatedServices.map((item, index) => { const RelatedIcon = serviceIcons[item.id] || Sparkles; return <Link to={`/servicios/${item.id}`} key={item.id}><span>{String(index + 1).padStart(2, '0')}</span><RelatedIcon size={22} aria-hidden="true"/><h3>{item.name}</h3><p>{item.description}</p><ArrowUpRight size={17} aria-hidden="true"/></Link>; })}</div></section>}
      <section className="service-detail-cta service-detail-section" aria-labelledby="service-detail-cta-title"><div><span className="service-detail-kicker">{`VISUAL CORP · ${data.settings.location}`}</span><h2 id="service-detail-cta-title">Toda gran pieza<br/>empieza <em>con una idea.</em></h2><p>Cuéntanos qué imaginas y revisaremos contigo los detalles de tu solicitud.</p></div><Link className="site-primary-button" to={quoteUrl}>Empezar mi cotización <ArrowUpRight size={18} aria-hidden="true"/></Link></section>
    </article>
  </DirectionalViewTransition>;
}

export function AboutPage() {
  const { data } = useWorkspace();
  return <><SiteTitle>La empresa</SiteTitle><AboutHero location={data.settings.location}/><section className="site-about-section" id="el-estudio"><div className="about-mark"><img src="/brand/visualcorp-symbol.png" alt="Símbolo Visual Corp"/><span>VISUAL CORP<br/><small>AGENCIA CREATIVA</small></span></div><div><Eyebrow>QUIÉNES SOMOS</Eyebrow><h2>Hacemos visible<br/>lo que imaginas.</h2><p>En Visual Corp creemos que cada negocio tiene una historia que merece verse. Reunimos creatividad, publicidad y producción visual para ayudar a convertir ideas en proyectos concretos.</p><p>Estamos en Milagro, Ecuador. Cuéntanos qué estás pensando y encontraremos un primer paso contigo.</p><Link to="/como-trabajamos" className="site-text-link">Conoce nuestro proceso <ArrowRight size={16}/></Link></div></section><StrategicBenefitsGrid/><EnvironmentBrandingMatrix compact/><Callout data={data}/></>;
}

export function ProcessPage() {
  const { data } = useWorkspace();
  return <><SiteTitle>Cómo trabajamos</SiteTitle><ProcessHero/><section className="site-process-section" id="como-empezamos"><div className="process-intro"><Eyebrow>ASÍ EMPEZAMOS</Eyebrow><h2>Primero entendemos<br/>el proyecto.</h2><p>No necesitas tener todas las respuestas listas. Cuéntanos lo que tienes en mente y completamos la información contigo.</p><Link className="site-primary-button" to="/contacto">Iniciar una conversación <ArrowUpRight size={16}/></Link></div><AnimatedList className="process-list" stagger={0.1}>{companyProcessSteps.map((step) => (
            <article key={step.n} id={`proceso-${step.n}`} tabIndex={-1}>
              <b>{step.n}</b>
              <div>
                <div className="process-step-3d">
                  <Title3D titleKey={step.titleKey} variant="badge" maxWidth={180} showAura={false} interactive={false} />
                </div>
                <h3>{step.title}</h3>
                <p>{step.text}</p>
              </div>
            </article>
          ))}</AnimatedList></section><PanoramicCategoryStrips/><section className="site-process-location"><Globe2 size={18}/><span><b>{data.settings.location}</b><small>Agencia de publicidad y marketing</small></span><Link to="/contacto">Contactar <ArrowUpRight size={14}/></Link></section></>;
}

export function ContactPage() {
  const { data } = useWorkspace();
  const reduceMotion = useReducedMotion();
  const [searchParams] = useSearchParams();
  const contactHeroRef = useRef<HTMLElement | null>(null);
  const contactFormRef = useRef<HTMLDivElement | null>(null);
  const contactLocationRef = useRef<HTMLElement | null>(null);
  const contactFaqRef = useRef<HTMLElement | null>(null);
  const [showContactDock, setShowContactDock] = useState(false);
  const contactServices = data.services.filter((service) => service.enabled);
  const requestedService = searchParams.get('servicio') || '';
  const initialContactService = contactServices.find((service) => service.id === requestedService || service.name.toLocaleLowerCase('es') === requestedService.toLocaleLowerCase('es'))?.name || '';
  const [selectedService, setSelectedService] = useState(initialContactService);
  const [locationMapView, setLocationMapView] = useState<'google' | 'visual'>('google');
  useEffect(() => setSelectedService(initialContactService), [initialContactService]);
  useEffect(() => {
    const hero = contactHeroRef.current;
    const form = contactFormRef.current;
    const location = contactLocationRef.current;
    const faq = contactFaqRef.current;
    if (!hero || !form || !location || !faq || !('IntersectionObserver' in window)) return undefined;
    const visible = new Map<Element, boolean>([[hero, true], [form, false], [location, false], [faq, false]]);
    const observer = new IntersectionObserver((entries) => {
      entries.forEach((entry) => {
        const minimumVisibleRatio = entry.target === form ? 0.22 : entry.target === faq || entry.target === location ? 0.1 : 0;
        const isPastHero = entry.target === hero && entry.boundingClientRect.bottom <= 12;
        visible.set(entry.target, entry.target === hero ? !isPastHero : entry.intersectionRatio >= minimumVisibleRatio && entry.isIntersecting);
      });
      setShowContactDock(!visible.get(hero) && !visible.get(form) && !visible.get(location) && !visible.get(faq));
    }, { threshold: [0, 0.1, 0.22] });
    [hero, form, location, faq].forEach((element) => observer.observe(element));
    return () => observer.disconnect();
  }, []);
  const whatsappText = selectedService
    ? `Hola, Visual Corp. Quisiera conversar sobre un proyecto de ${selectedService.toLocaleLowerCase('es')}.`
    : 'Hola, Visual Corp. Quisiera conversar sobre un proyecto.';
  const whatsapp = `${whatsappHref(data.settings.contactPhone)}?text=${encodeURIComponent(whatsappText)}`;
  const phoneLink = `tel:${data.settings.contactPhone.replace(/[^\d+]/g, '')}`;
  const socials = socialLinks(data.settings);
  const googleMapsOpenUrl = getGoogleMapsOpenUrl('', publicAddress);
  const googleMapsEmbedUrl = getGoogleMapsEmbedUrl('', publicAddress);
  return <><SiteTitle>Contacto</SiteTitle>
    <ContactHero sectionRef={contactHeroRef} whatsapp={whatsapp} address={publicAddress}/>
    <section className="contact-workspace" id="contacto-opciones" aria-label="Opciones para contactar a Visual Corp">
        <div className="contact-info-column"><div className="contact-section-heading"><Eyebrow>CONTACTO DIRECTO</Eyebrow><h2>Elige cómo<br/>empezar.</h2><p>Escríbenos directamente o déjanos los detalles y los revisaremos contigo.</p></div>
        <AnimatedList className="contact-channel-cards" stagger={0.075}>
          <a className="contact-channel-card contact-channel-whatsapp" href={whatsapp} target="_blank" rel="noopener noreferrer"><span className="contact-channel-icon"><MessageCircle size={19}/></span><span><small>CONVERSACIÓN DIRECTA</small><b>WhatsApp principal</b><em>{data.settings.contactPhone}</em></span><ArrowUpRight size={17}/></a>
          {String(data.settings.whatsappSecondary || '').trim() && <a className="contact-channel-card contact-channel-whatsapp" href={`${whatsappHref(data.settings.whatsappSecondary)}?text=${encodeURIComponent(whatsappText)}`} target="_blank" rel="noopener noreferrer"><span className="contact-channel-icon"><MessageCircle size={19}/></span><span><small>OTRO CANAL DIRECTO</small><b>WhatsApp alternativo</b><em>{data.settings.whatsappSecondary}</em></span><ArrowUpRight size={17}/></a>}
          <a className="contact-channel-card" href={phoneLink}><span className="contact-channel-icon phone-icon"><Phone size={18}/></span><span><small>LLAMADA</small><b>Llámanos</b><em>{data.settings.contactPhone}</em></span><ArrowUpRight size={17}/></a>
          <Link className="contact-channel-card" to="/registro-cliente"><span className="contact-channel-icon"><UserPlus size={18}/></span><span><small>FACTURACIÓN Y PEDIDOS</small><b>Registro de clientes</b><em>Completa tus datos en 30 segundos</em></span><ArrowUpRight size={17}/></Link>
          {socials.map((social) => <a key={social.platform} className="contact-channel-card" href={social.href} target="_blank" rel="noopener noreferrer"><span className={`contact-channel-icon social-channel-icon social-icon-${social.platform}`}><SocialMark platform={social.platform} size={18}/></span><span><small>REDES SOCIALES</small><b>{social.label}</b><em>{social.detail}</em></span><ArrowUpRight size={17}/></a>)}
        </AnimatedList>
        <div className="contact-service-picker"><div><small>¿YA SABES QUÉ BUSCAS?</small><span>Elige una opción para preparar tu mensaje.</span></div><div className="contact-service-chips" role="group" aria-label="Selecciona una familia de trabajo">{contactServices.map((service) => <button key={service.id} type="button" className={selectedService === service.name ? 'is-selected' : ''} aria-pressed={selectedService === service.name} onClick={() => setSelectedService((current) => current === service.name ? '' : service.name)}>{service.name}</button>)}</div><p className="contact-service-feedback" aria-live="polite">{selectedService ? `Listo: ${selectedService}. También prepararemos tu mensaje de WhatsApp.` : 'Puedes elegir una familia o pedir orientación.'}</p><a className="contact-service-link" href="#contacto-formulario">{selectedService ? `Formulario: ${selectedService}` : 'Prefiero que me orienten'} <ChevronRight size={14}/></a></div>
      </div>
      <motion.div className="contact-form-column" ref={contactFormRef} id="contacto-formulario" tabIndex={-1} initial={reduceMotion ? false : { opacity: 0, x: 18 }} whileInView={reduceMotion ? undefined : { opacity: 1, x: 0 }} viewport={{ once: true, amount: 0.16 }} transition={{ duration: 0.5, delay: reduceMotion ? 0 : 0.08, ease: 'easeOut' }}><div className="contact-form-intro"><span className="contact-form-step">01 <i/> 01</span><span>FORMULARIO DE CONTACTO</span></div><LeadForm initialService={initialContactService} selectedService={selectedService} onServiceChange={setSelectedService}/></motion.div>
    </section>
    <motion.section className="contact-location-section" id="contacto-ubicacion" tabIndex={-1} ref={contactLocationRef} aria-labelledby="contact-location-title" initial={reduceMotion ? false : { opacity: 0, y: 16 }} whileInView={reduceMotion ? undefined : { opacity: 1, y: 0 }} viewport={{ once: true, amount: 0.12 }} transition={{ duration: 0.5, ease: 'easeOut' }}>
      <div className="contact-location-copy">
        <Eyebrow>VISÍTANOS EN MILAGRO</Eyebrow>
        <h2 id="contact-location-title">Encuéntranos<br/><em>en Milagro.</em></h2>
        <p>Consulta nuestra ubicación y elige la vista que te resulte más útil para orientarte.</p>
        <div className="contact-location-address"><span><MapPin size={19}/></span><div><b>{publicAddress}</b><small>Milagro, Ecuador</small></div></div>
        <a className="contact-location-directions" href={googleMapsOpenUrl} target="_blank" rel="noopener noreferrer">Abrir en Google Maps <ArrowUpRight size={15}/></a>
        <div className="contact-map-toggle" role="group" aria-label="Elige cómo visualizar la ubicación">
          <button type="button" aria-pressed={locationMapView === 'google'} aria-controls="contact-location-map" onClick={() => setLocationMapView('google')}><MapPin size={16}/> Google Maps</button>
          <button type="button" aria-pressed={locationMapView === 'visual'} aria-controls="contact-location-map" onClick={() => setLocationMapView('visual')}><PanelsTopLeft size={16}/> Mapa ilustrado</button>
        </div>
      </div>
      <figure className={`contact-location-map-card is-${locationMapView}`}>
        <div className="contact-location-map-topline"><span><i/>{locationMapView === 'google' ? 'MAPA INTERACTIVO' : 'MAPA DE VISUAL CORP'}</span><small>Milagro, Ecuador</small></div>
        <div id="contact-location-map" className="contact-map-viewport" role="region" aria-label={locationMapView === 'google' ? 'Mapa interactivo de Google Maps de la ubicación de Visual Corp' : 'Mapa ilustrado de referencia de Visual Corp'}>
          <motion.div key={locationMapView} className="contact-map-layer" initial={reduceMotion ? false : { opacity: 0, y: 7, scale: 0.99 }} animate={{ opacity: 1, y: 0, scale: 1 }} transition={{ duration: reduceMotion ? 0 : 0.24, ease: 'easeOut' }}>
            {locationMapView === 'google'
              ? <iframe title={`Google Maps: ${publicAddress}`} src={googleMapsEmbedUrl} loading="lazy" referrerPolicy="strict-origin-when-cross-origin" allowFullScreen/>
              : <img src="/images/location/visual-corp-map.webp" alt="Mapa ilustrado de Visual Corp en Milagro" loading="lazy"/>}
          </motion.div>
        </div>
        <motion.figcaption key={locationMapView} className="contact-location-map-caption" initial={reduceMotion ? false : { opacity: 0, y: 4 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: reduceMotion ? 0 : 0.2, ease: 'easeOut' }}><span className="contact-location-map-icon">{locationMapView === 'google' ? <MapPin size={16}/> : <PanelsTopLeft size={16}/>}</span><span><b>{locationMapView === 'google' ? 'Ubicación interactiva' : 'Mapa ilustrado de la empresa'}</b><small>{locationMapView === 'google' ? 'Explora la zona o abre la ruta en Google Maps.' : 'Referencia visual; confirma la ruta exacta con Google Maps.'}</small></span></motion.figcaption>
      </figure>
    </motion.section>
    <section className="contact-next-steps" aria-labelledby="contact-next-title"><div className="contact-next-heading"><Eyebrow>UN BUEN COMIENZO</Eyebrow><h2 id="contact-next-title">Así ponemos<br/>tu idea en marcha.</h2><p>Una conversación sencilla nos ayuda a entender lo que necesitas y revisar contigo el siguiente paso.</p></div><AnimatedList className="contact-step-list" stagger={0.12}><article><span>01</span><div><b>Cuéntanos tu idea</b><p>Indica qué quieres comunicar, crear o resolver.</p></div><MessageCircle size={18}/></article><article><span>02</span><div><b>Comparte lo que ya sabes</b><p>Medidas, cantidades, referencias o una foto pueden orientar la conversación.</p></div><Sparkles size={18}/></article><article><span>03</span><div><b>Revisamos cómo avanzar</b><p>El alcance, los valores y los tiempos se confirman según cada proyecto.</p></div><ArrowRight size={18}/></article></AnimatedList></section>
    <section className="contact-faq" ref={contactFaqRef} aria-labelledby="contact-faq-title"><div className="contact-faq-heading"><Eyebrow>ANTES DE ESCRIBIR</Eyebrow><h2 id="contact-faq-title">Preguntas frecuentes</h2></div><div className="contact-faq-list"><details><summary>¿Necesito tener el diseño listo?<ChevronDown size={17}/></summary><p>No. Puedes empezar con una idea, una necesidad o una referencia. Si ya tienes un diseño, medidas o cantidades, compártelas para orientar mejor la conversación.</p></details><details><summary>¿Cómo se definen los valores y tiempos?<ChevronDown size={17}/></summary><p>Se revisan según el tipo de trabajo y sus detalles. El equipo confirma el alcance, los valores y los tiempos antes de cotizar.</p></details><details><summary>¿Puedo visitar Visual Corp?<ChevronDown size={17}/></summary><p>Estamos en {publicAddress}. Abre la ubicación en Maps desde esta página para planificar tu visita.</p></details></div></section>
    {showContactDock && <nav className="contact-mobile-dock" aria-label="Acciones rápidas de contacto"><a className="contact-mobile-dock-whatsapp" href={whatsapp} target="_blank" rel="noreferrer"><MessageCircle size={17} aria-hidden="true"/><span>WhatsApp</span><ArrowUpRight size={15} aria-hidden="true"/></a><a className="contact-mobile-dock-form" href="#contacto-formulario"><span>Ir al formulario</span><ArrowDownRight size={15} aria-hidden="true"/></a></nav>}
  </>;
}

export function PublicQuotePage() {
  const [searchParams] = useSearchParams();
  const urlKey = searchParams.toString();
  const sourceChannel = useMemo(() => resolveQuoteSourceChannel(searchParams), [searchParams]);
  const [quoteResetVersion, setQuoteResetVersion] = useState(0);
  const requestedService = searchParams.get('servicio') || '';
  const requestedFamilies = searchParams.getAll('familia');
  const requestedSkus = searchParams.getAll(STOREFRONT_SKU_PARAM);
  const requestedRanges = searchParams.getAll('cantidad');
  const requestedLines = searchParams.getAll('producto').flatMap((value, index) => {
    const product = value.trim();
    return product ? [{ product, sku: requestedSkus[index] || '', family: requestedFamilies[index] || '', range: requestedRanges[index] || '' }] : [];
  });
  const requestedProducts = requestedLines.map((line) => line.product);
  const requestedProductSkus = requestedLines.map((line) => line.sku);
  const requestedQuantityRanges = requestedLines.map((line) => line.range);
  const { data } = useWorkspace();
  const [quoteData, setQuoteData] = useState<QuoteDraft | null>(null);
  const [quoteValidationError, setQuoteValidationError] = useState('');
  const handleQuoteChange = useCallback((draft: QuoteDraft) => {
    setQuoteData(draft);
    setQuoteValidationError('');
  }, []);
  const handleQuoteSubmitted = useCallback(() => {
    clearQuoteConfiguratorDraft(urlKey);
    setQuoteResetVersion((version) => version + 1);
  }, [urlKey]);
  const services = useMemo(() => data.services.filter((item) => item.enabled), [data.services]);
  const serviceName = (value: string) => services.find((item) => item.id === value || item.name.toLocaleLowerCase('es') === value.toLocaleLowerCase('es'))?.name || '';
  const service = serviceName(requestedService);
  const itemServices = requestedFamilies.length ? requestedLines.map((line) => serviceName(line.family)) : [];
  const requestKey = `${urlKey}|${service}|${itemServices.join('|')}|${quoteResetVersion}`;
  const quoteWhatsappBaseUrl = String(data.settings.contactPhone || '').trim() ? whatsappHref(data.settings.contactPhone) : '';
  return <><PageMeta title="Solicitar cotización" description="Configura los artículos, medidas, acabados e instalación de tu proyecto y solicita una cotización personalizada con Visual Corp." path="/cotizador"/><SiteTitle>Solicitar cotización</SiteTitle><PageHero ambientVideo="aurora" eyebrow="COTIZA TU PROYECTO" title={<>Cuéntanos lo que<br/>quieres hacer.</>} description="Prepara los detalles de tu proyecto y envía una solicitud al equipo. Los valores y condiciones se confirman antes de cotizar." primary={{ label: 'Armar mi solicitud', to: '#cotizador-visualcorp' }} secondary={{ label: 'Ver servicios', to: '/servicios' }}/><section className="site-quote-workspace" id="cotizador-visualcorp" tabIndex={-1}><nav className="site-quote-flow" aria-label="Etapas de la solicitud"><a href="#quote-items-title"><span className="site-quote-flow-index" aria-hidden="true">01</span><span><strong>Detalla tu proyecto</strong><small>Artículos y, si aplica, instalación.</small></span></a><a href="#formulario-cotizacion"><span className="site-quote-flow-index" aria-hidden="true">02</span><span><strong>Comparte tus datos</strong><small>Para que el equipo responda tu solicitud.</small></span></a></nav><QuoteConfigurator key={requestKey} services={services} whatsappBaseUrl={quoteWhatsappBaseUrl} initialService={service} initialProducts={requestedProducts} initialProductSkus={requestedProductSkus} initialItemServices={itemServices} initialQuantityRanges={requestedQuantityRanges} sourceChannel={sourceChannel} draftKey={urlKey} validationMessage={quoteValidationError} onChange={handleQuoteChange}/><div className="site-quote-request" id="formulario-cotizacion" tabIndex={-1}><LeadForm key={quoteResetVersion} variant="quote" initialService={quoteData?.service || service} quoteData={quoteData} draftStorageKey="public-quote" onQuoteValidationError={setQuoteValidationError} onSubmitSuccess={handleQuoteSubmitted}/></div></section></>;
}
function PageHero({ eyebrow, title, description, compact = false, primary, secondary, ambientVideo }: {
  eyebrow: string;
  title: React.ReactNode;
  description: string;
  compact?: boolean;
  primary?: { label: string; to: string };
  secondary?: { label: string; to: string };
  ambientVideo?: AmbientVideoClip;
}) {
  const action = (item, className, Icon) => item.to.startsWith('#')
    ? <a className={className} href={item.to}>{item.label} <Icon size={16}/></a>
    : <Link className={className} to={item.to}>{item.label} <Icon size={16}/></Link>;
  return <section className={`site-page-hero${compact ? ' compact' : ''}${ambientVideo ? ' has-ambient-video' : ''}`}>{ambientVideo ? <AmbientVideoLayer clip={ambientVideo} variant="page-hero" parallax playbackRate={0.78}/> : <div className="site-hero-glow glow-pink"/>}<div className="site-page-hero-inner"><Eyebrow light>{eyebrow}</Eyebrow><h1>{title}</h1><p>{description}</p><div className="site-page-hero-actions">{primary && action(primary, 'site-primary-button', ArrowUpRight)}{secondary && action(secondary, 'site-secondary-button', ArrowRight)}</div></div></section>;
}

function Callout({ data, title = '¿Tienes una idea en mente?' }) {
  return <section className="site-callout"><div><Eyebrow light>HABLEMOS DE TU PROYECTO</Eyebrow><h2>{title}</h2><p>Comparte lo que buscas. Revisaremos contigo el siguiente paso.</p></div><Link className="site-primary-button" to="/contacto">Contactar a Visual Corp <ArrowUpRight size={16}/></Link></section>;
}

function PageNotFound({ title }) { return <section className="site-not-found"><Eyebrow>VISUAL CORP</Eyebrow><h1>{title}</h1><p>Revisa la lista de servicios o vuelve al inicio.</p><Link to="/servicios" className="site-primary-button">Ver servicios <ArrowRight size={16}/></Link></section>; }
