import React, { useState, useEffect, useRef } from 'react';
import { NavLink, Link, useLocation } from 'react-router-dom';
import {
  ChevronDown,
  LogOut,
  PanelLeftClose,
  PanelLeftOpen,
  Search,
  Moon,
  Sun,
  type LucideIcon,
} from 'lucide-react';
import { Avatar } from '../components/ui/Avatar';
import { PulsingBeacon } from '../components/ui/MagicComponents';
import type { AppNavLink, AppNavGroup, NavigationPreferences, NavigationStyle } from './navigation';
import { ThemeSwitcher } from '../components/ui/ThemeSwitcher';
import { NavigationStylePicker } from './NavigationStylePicker';
import './sidebar.css';

const wordmark = '/brand/visualcorp-wordmark.png';
const brandSymbol = '/brand/visualcorp-symbol.png';

export type SidebarGroupWithItems = AppNavGroup & { items: AppNavLink[] };

export type SidebarProps = {
  area: 'admin' | 'operations';
  isCollapsed: boolean;
  onToggleCollapse: () => void;
  mobileOpen: boolean;
  onCloseMobile: () => void;
  navGroups: SidebarGroupWithItems[];
  navigationStyle: NavigationStyle;
  navigationPreferences: NavigationPreferences;
  onNavigationPreferencesChange: (preferences: NavigationPreferences) => void;
  activeNavGroup?: SidebarGroupWithItems;
  directNavLinks: AppNavLink[];
  profileQuickLinks?: AppNavLink[];
  profileQuickTitle?: string;
  userDisplayName: string;
  userEmail: string;
  profileLabel: string;
  googleAvatarUrl?: string;
  signOut: () => void;
  leadsCount: number;
  theme?: 'light' | 'dark';
  toggleTheme?: () => void;
};

export function Sidebar({
  area,
  isCollapsed,
  onToggleCollapse,
  mobileOpen,
  onCloseMobile,
  navGroups,
  navigationStyle,
  navigationPreferences,
  onNavigationPreferencesChange,
  activeNavGroup,
  directNavLinks,
  profileQuickLinks = [],
  profileQuickTitle = 'Tu perfil',
  userDisplayName,
  userEmail,
  profileLabel,
  googleAvatarUrl,
  signOut,
  leadsCount,
  theme = 'light',
  toggleTheme,
}: SidebarProps) {
  const { pathname } = useLocation();
  const [isMobileDrawerLayout, setIsMobileDrawerLayout] = useState(false);

  useEffect(() => {
    const mobileViewport = window.matchMedia('(max-width: 1100px)');
    const adaptiveTabletRail = window.matchMedia('(min-width: 768px) and (max-width: 1100px)');
    const updateLayout = () => {
      setIsMobileDrawerLayout(
        mobileViewport.matches && !(navigationStyle === 'adaptive' && adaptiveTabletRail.matches)
      );
    };

    updateLayout();
    mobileViewport.addEventListener('change', updateLayout);
    adaptiveTabletRail.addEventListener('change', updateLayout);
    return () => {
      mobileViewport.removeEventListener('change', updateLayout);
      adaptiveTabletRail.removeEventListener('change', updateLayout);
    };
  }, [navigationStyle]);

  // Acordeón en modo desplegado
  const [expandedGroups, setExpandedGroups] = useState<Record<string, boolean>>(() =>
    activeNavGroup ? { [activeNavGroup.id]: true } : { [navGroups[0]?.id || '']: true }
  );

  // Mantener abierto el grupo que contenga la ruta actual
  useEffect(() => {
    if (activeNavGroup) {
      setExpandedGroups((curr) => ({ ...curr, [activeNavGroup.id]: true }));
    }
  }, [activeNavGroup?.id]);

  // Estado de flyout flotante para grupos en modo compactado
  const [activeFlyout, setActiveFlyout] = useState<{
    groupId: string;
    top: number;
  } | null>(null);

  // Estado de tooltip flotante en modo compactado
  const [tooltip, setTooltip] = useState<{
    text: string;
    top: number;
  } | null>(null);

  // Popover de perfil de usuario en modo compactado
  const [profileFlyout, setProfileFlyout] = useState<{ top: number } | null>(null);
  const [searchOpen, setSearchOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');

  const sidebarRef = useRef<HTMLElement>(null);
  const flyoutRef = useRef<HTMLDivElement>(null);
  const profileTriggerRef = useRef<HTMLButtonElement>(null);
  const searchTriggerRef = useRef<HTMLButtonElement>(null);
  const searchInputRef = useRef<HTMLInputElement>(null);
  const suppressFocusOpenRef = useRef(false);

  const focusClosedTrigger = (trigger: HTMLElement | null) => {
    if (!trigger) return;
    suppressFocusOpenRef.current = true;
    trigger.focus();
    window.setTimeout(() => { suppressFocusOpenRef.current = false; }, 0);
  };

  // Cerrar flyouts flotantes en resize, scroll o escape
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        const openDialog = document.querySelector('dialog[open]');
        if (openDialog) return;
        if (profileFlyout) {
          setProfileFlyout(null);
          focusClosedTrigger(profileTriggerRef.current);
        } else if (searchOpen) {
          setSearchOpen(false);
          setSearchQuery('');
          focusClosedTrigger(searchTriggerRef.current);
        } else if (activeFlyout) {
          setActiveFlyout(null);
          focusClosedTrigger(document.getElementById(`nav-group-trigger-${area}-${activeFlyout.groupId}`));
        } else if (mobileOpen && isMobileDrawerLayout) {
          onCloseMobile();
          document.querySelector<HTMLButtonElement>('.mobile-menu-button')?.focus();
        }
        setProfileFlyout(null);
        setTooltip(null);
      }
    };

    const handlePointerDown = (e: PointerEvent) => {
      const target = e.target as Node;
      const isInsideSidebar = sidebarRef.current?.contains(target);
      const isInsideFlyout = flyoutRef.current?.contains(target);
      if (!isInsideSidebar && !isInsideFlyout) {
        setActiveFlyout(null);
        setProfileFlyout(null);
        setTooltip(null);
        setSearchOpen(false);
        setSearchQuery('');
      }
    };
    const handleViewportChange = () => {
      setActiveFlyout(null);
      setProfileFlyout(null);
      setTooltip(null);
    };

    window.addEventListener('keydown', handleKeyDown);
    window.addEventListener('resize', handleViewportChange);
    window.addEventListener('scroll', handleViewportChange);
    document.addEventListener('pointerdown', handlePointerDown);
    return () => {
      window.removeEventListener('keydown', handleKeyDown);
      window.removeEventListener('resize', handleViewportChange);
      window.removeEventListener('scroll', handleViewportChange);
      document.removeEventListener('pointerdown', handlePointerDown);
    };
  }, [activeFlyout, area, isMobileDrawerLayout, mobileOpen, onCloseMobile, profileFlyout, searchOpen]);

  // Al navegar, cerrar drawers y flyouts
  useEffect(() => {
    setActiveFlyout(null);
    setProfileFlyout(null);
    setTooltip(null);
    setSearchOpen(false);
    setSearchQuery('');
    onCloseMobile();
  }, [pathname]);

  const toggleGroup = (groupId: string) => {
    setExpandedGroups((curr) => ({ ...curr, [groupId]: !curr[groupId] }));
  };

  const showTooltip = (text: string, e: React.MouseEvent<HTMLElement> | React.FocusEvent<HTMLElement>) => {
    if (!isCollapsed) return;
    const rect = e.currentTarget.getBoundingClientRect();
    setTooltip({ text, top: rect.top + rect.height / 2 - 12 });
  };

  const hideTooltip = () => {
    setTooltip(null);
  };

  const profileAvatar = (
    <Avatar
      name={userDisplayName}
      src={googleAvatarUrl}
      size="md"
      className="profile-avatar"
      badge={googleAvatarUrl ? <span className="vc-google-avatar-mark">G</span> : undefined}
    />
  );

  const openGroupFlyout = (groupId: string, trigger: HTMLButtonElement) => {
    if (!isCollapsed) return;
    const rect = trigger.getBoundingClientRect();
    setTooltip(null);
    setProfileFlyout(null);
    setActiveFlyout({ groupId, top: Math.max(12, Math.min(rect.top - 10, window.innerHeight - 340)) });
  };

  const handleGroupTriggerMouseEnter = (groupId: string, e: React.MouseEvent<HTMLButtonElement>) => {
    openGroupFlyout(groupId, e.currentTarget);
  };

  const openProfileFlyout = (trigger: HTMLElement) => {
    if (!isCollapsed) return;
    const rect = trigger.getBoundingClientRect();
    setTooltip(null);
    setActiveFlyout(null);
    setProfileFlyout({ top: Math.max(12, rect.top - 120) });
  };

  const renderNavLinkItem = (link: AppNavLink, isSubitem = false, inFlyout = false) => {
    const Icon = link.icon;
    const isCrm = link.to === '/operaciones/crm';
    const badgeCount = isCrm && leadsCount > 0 ? leadsCount : undefined;

    return (
      <NavLink
        key={link.to}
        end={link.end}
        to={link.to}
        title={isCollapsed && !inFlyout ? undefined : link.label}
        aria-label={link.label}
        onMouseEnter={(e) => {
          if (!inFlyout) showTooltip(link.label, e);
        }}
        onMouseLeave={hideTooltip}
        onFocus={(e) => {
          if (!inFlyout) showTooltip(link.label, e);
        }}
        onBlur={(e) => {
          if (inFlyout && !e.currentTarget.parentElement?.contains(e.relatedTarget as Node | null)) {
            setActiveFlyout(null);
          } else if (!inFlyout) {
            hideTooltip();
          }
        }}
        onClick={() => {
          setActiveFlyout(null);
          setSearchOpen(false);
          setSearchQuery('');
          if (isMobileDrawerLayout) {
            document.querySelector<HTMLButtonElement>('.mobile-menu-button')?.focus();
          }
          onCloseMobile();
        }}
        className={({ isActive }) =>
          `sidebar-nav-item${isActive ? ' is-active' : ''}${isSubitem ? ' is-subitem' : ''}${inFlyout ? ' is-flyout-item' : ''}`
        }
      >
        <span className="sidebar-nav-icon" aria-hidden="true">
          <Icon size={18} />
        </span>
        <span className="sidebar-nav-label">{link.label}</span>
        {badgeCount !== undefined && (
          <span className="sidebar-item-badge" title={`${badgeCount} solicitudes nuevas`}>
            {badgeCount}
          </span>
        )}
      </NavLink>
    );
  };

  const renderGridNavigation = () => (
    <>
      <div className="sidebar-grid-direct-links">
        {directNavLinks.map((link) => renderNavLinkItem(link, false))}
      </div>
      {navGroups.map((group) => {
        const GroupIcon = group.icon;
        const isExpanded = Boolean(expandedGroups[group.id]);
        const containsCurrentPage = group.id === activeNavGroup?.id;
        const groupControlId = 'nav-grid-group-' + area + '-' + group.id;
        if (group.items.length === 1) return renderNavLinkItem(group.items[0]);
        return (
          <section key={group.id} className={'sidebar-grid-group' + (containsCurrentPage ? ' has-active-child' : '')}>
            <button
              type="button"
              className="sidebar-grid-group-trigger"
              aria-expanded={isExpanded}
              aria-controls={groupControlId}
              onClick={() => toggleGroup(group.id)}
            >
              <span className="sidebar-nav-icon" aria-hidden="true"><GroupIcon size={17} /></span>
              <span>{group.label}</span>
              <span className="sidebar-group-badge">{group.items.length}</span>
              <ChevronDown size={14} className="sidebar-group-chevron" aria-hidden="true" />
            </button>
            {isExpanded && (
              <div id={groupControlId} className="sidebar-grid-links">
                {group.items.map((link) => renderNavLinkItem(link, true))}
              </div>
            )}
          </section>
        );
      })}
    </>
  );

  const renderDropdownNavigation = () => {
    const query = searchQuery.trim().toLocaleLowerCase();
    const matches = (label: string, groupLabel = '') => !query || label.toLocaleLowerCase().includes(query) || groupLabel.toLocaleLowerCase().includes(query);
    const matchingDirectLinks = directNavLinks.filter((link) => matches(link.label));
    const matchingGroups = navGroups
      .map((group) => ({ ...group, items: group.items.filter((link) => matches(link.label, group.label)) }))
      .filter((group) => group.items.length > 0);
    const hasResults = matchingDirectLinks.length > 0 || matchingGroups.length > 0;
    const resultsId = 'sidebar-navigation-results-' + area;

    return (
      <div className="sidebar-navigation-dropdown">
        <button
          ref={searchTriggerRef}
          type="button"
          className="sidebar-navigation-dropdown-trigger"
          aria-expanded={searchOpen}
          aria-controls={searchOpen ? resultsId : undefined}
          onClick={() => {
            const nextOpen = !searchOpen;
            setSearchOpen(nextOpen);
            if (nextOpen) window.requestAnimationFrame(() => searchInputRef.current?.focus());
            else setSearchQuery('');
          }}
        >
          <Search size={16} aria-hidden="true" />
          <span>Explorar secciones</span>
          <ChevronDown size={14} className="sidebar-group-chevron" aria-hidden="true" />
        </button>
        {searchOpen && (
          <div id={resultsId} className="sidebar-navigation-dropdown-panel">
            <label className="sidebar-navigation-search">
              <Search size={15} aria-hidden="true" />
              <span className="sr-only">Buscar una sección</span>
              <input
                ref={searchInputRef}
                type="search"
                value={searchQuery}
                autoComplete="off"
                placeholder="Buscar una sección…"
                onChange={(event) => setSearchQuery(event.target.value)}
                onKeyDown={(event) => {
                  if (event.key === 'Escape') {
                    event.stopPropagation();
                    setSearchOpen(false);
                    setSearchQuery('');
                    focusClosedTrigger(searchTriggerRef.current);
                  }
                }}
              />
            </label>
            <div className="sidebar-navigation-dropdown-results" role="group" aria-label="Secciones disponibles">
              {matchingDirectLinks.map((link) => renderNavLinkItem(link))}
              {matchingGroups.map((group) => (
                <section key={group.id} className="sidebar-navigation-search-group" aria-label={group.label}>
                  <span className="sidebar-navigation-search-group-title">
                    {group.label}
                    <span className="sidebar-group-badge" aria-label={`${group.items.length} secciones`}>{group.items.length}</span>
                  </span>
                  {group.items.map((link) => renderNavLinkItem(link, true))}
                </section>
              ))}
              {!hasResults && <p className="sidebar-navigation-search-empty" role="status">No hay secciones que coincidan.</p>}
            </div>
          </div>
        )}
      </div>
    );
  };
  return (
    <>
      <aside
        id="sidebar-workspace"
        ref={sidebarRef}
        className={`sidebar ${mobileOpen ? 'is-mobile-open' : ''}`}
        aria-label="Panel de navegación principal"
        aria-hidden={isMobileDrawerLayout && !mobileOpen}
        inert={isMobileDrawerLayout && !mobileOpen}
      >
        {/* Cabecera de marca con alternador */}
        <div className="sidebar-brand-wrapper">
          <Link
            to="/"
            className="sidebar-brand-link"
            aria-label="Visual Corp, ir a la página pública"
            title="Visual Corp — Ir a la página pública"
          >
            <img
              src={brandSymbol}
              alt="Visual Corp"
              className="sidebar-brand-symbol"
            />
            <img
              src={wordmark}
              alt="Visual Corp"
              className="sidebar-brand-wordmark"
            />
          </Link>

          <button
            type="button"
            className="sidebar-toggle-inline-btn"
            onClick={onToggleCollapse}
            aria-label={isCollapsed ? 'Expandir barra lateral (Ctrl+B)' : 'Contraer barra lateral (Ctrl+B)'}
            title={isCollapsed ? 'Expandir barra lateral (Ctrl+B)' : 'Contraer barra lateral (Ctrl+B)'}
          >
            {isCollapsed ? <PanelLeftOpen size={16} /> : <PanelLeftClose size={16} />}
          </button>
        </div>

        {/* Píldora de estado de sesión */}
        <div
          className="sidebar-session-banner"
          title={profileLabel ? `Sesión segura · ${profileLabel}` : 'Sesión segura · En línea'}
          onMouseEnter={(e) => showTooltip(profileLabel ? `Sesión segura · ${profileLabel}` : 'Sesión segura', e)}
          onMouseLeave={hideTooltip}
        >
          <PulsingBeacon size={7} color="#10b981" />
          <span className="sidebar-session-text">
            SESIÓN SEGURA
            <span className="sidebar-session-role"> · En línea</span>
          </span>
        </div>

        {/* Lista de navegación */}
        <nav className="sidebar-nav-container" aria-label="Navegación de módulos">
          <span className="sidebar-section-kicker">Espacio de trabajo</span>

          {navigationStyle === 'grid' && renderGridNavigation()}
          {navigationStyle === 'dropdown' && renderDropdownNavigation()}
          {navigationStyle !== 'grid' && navigationStyle !== 'dropdown' && (
            <>
          {/* Enlaces directos (ej. Inicio) */}
          {directNavLinks.map((link) => renderNavLinkItem(link, false))}

          {!isCollapsed && profileQuickLinks.length > 0 && (
            <section className="sidebar-profile-shortcuts" aria-label={profileQuickTitle}>
              <span className="sidebar-section-kicker sidebar-profile-shortcuts-kicker">
                {profileQuickTitle}
              </span>
              <div className="sidebar-profile-shortcuts-list">
                {profileQuickLinks.map((link) => renderNavLinkItem(link, false))}
              </div>
            </section>
          )}

          {/* Grupos de navegación */}
          {navGroups.map((group) => {
            const GroupIcon = group.icon;
            const isExpanded = Boolean(expandedGroups[group.id]);
            const containsCurrentPage = group.id === activeNavGroup?.id;
            const groupControlId = `nav-group-${area}-${group.id}`;

            if (group.items.length === 1) return renderNavLinkItem(group.items[0]);

            // En modo compactado (Collapsed)
            if (isCollapsed) {
              return (
                <div key={group.id} className="sidebar-collapsed-group-wrapper">
                  <button
                    id={`nav-group-trigger-${area}-${group.id}`}
                    type="button"
                    className={`sidebar-collapsed-trigger-btn${
                      containsCurrentPage ? ' has-active-child' : ''
                    }${activeFlyout?.groupId === group.id ? ' is-flyout-open' : ''}`}
                    aria-label={`${group.label}, ${group.items.length} secciones${containsCurrentPage ? ', contiene la sección actual' : ''}`}
                    title={group.label}
                    aria-expanded={activeFlyout?.groupId === group.id}
                    aria-controls={activeFlyout?.groupId === group.id ? groupControlId : undefined}
                    onMouseEnter={(e) => handleGroupTriggerMouseEnter(group.id, e)}
                    onFocus={(e) => {
                      if (!suppressFocusOpenRef.current) openGroupFlyout(group.id, e.currentTarget);
                    }}
                    onBlur={(e) => {
                      if (!e.currentTarget.parentElement?.contains(e.relatedTarget as Node | null)) setActiveFlyout(null);
                    }}
                    onClick={(e) => openGroupFlyout(group.id, e.currentTarget)}
                  >
                    <GroupIcon size={18} />
                    <span className="sidebar-collapsed-label">{group.label}</span>
                    <span className="sidebar-group-badge" aria-hidden="true">{group.items.length}</span>
                    {containsCurrentPage && <span className="sidebar-collapsed-active-dot" />}
                  </button>
                  {activeFlyout?.groupId === group.id && (
                    <div
                      id={groupControlId}
                      ref={flyoutRef}
                      className="sidebar-flyout-popover"
                      style={{ top: activeFlyout.top }}
                      onMouseLeave={() => setActiveFlyout(null)}
                      role="group"
                      aria-label={`Opciones de ${group.label}`}
                    >
                      <div className="sidebar-flyout-header">
                        <span className="sidebar-flyout-title">{group.label}</span>
                        <span className="sidebar-group-badge">{group.items.length}</span>
                      </div>
                      {group.items.map((link) => renderNavLinkItem(link, false, true))}
                    </div>
                  )}
                </div>
              );
            }

            // En modo desplegado (Expanded)
            return (
              <section
                key={group.id}
                className={`sidebar-accordion-group${containsCurrentPage ? ' has-active-child' : ''}${
                  isExpanded ? ' is-open' : ''
                }`}
              >
                <button
                  type="button"
                  className="sidebar-group-header-btn"
                  aria-expanded={isExpanded}
                  aria-controls={groupControlId}
                  onClick={() => toggleGroup(group.id)}
                >
                  <span className="sidebar-nav-icon" aria-hidden="true">
                    <GroupIcon size={17} />
                  </span>
                  <span className="sidebar-nav-label">{group.label}</span>
                  <span className="sidebar-group-badge">{group.items.length}</span>
                  <ChevronDown size={14} className="sidebar-group-chevron" aria-hidden="true" />
                </button>

                {isExpanded && (
                  <div className="sidebar-group-subitems" id={groupControlId}>
                    {group.items.map((link) => renderNavLinkItem(link, true))}
                  </div>
                )}
              </section>
            );
          })}
            </>
          )}
        </nav>

        <div className="sidebar-footer-dock">
          <NavigationStylePicker value={navigationPreferences} isCollapsed={isCollapsed} onSave={onNavigationPreferencesChange} />
          {/* Selector de tema visual (Claro / Oscuro) */}
          {toggleTheme && (
            isCollapsed ? (
              <div className="sidebar-collapsed-theme-wrapper">
                <ThemeSwitcher
                  theme={theme || 'light'}
                  onToggle={toggleTheme}
                  variant="icon"
                />
              </div>
            ) : (
              <ThemeSwitcher
                theme={theme || 'light'}
                onToggle={toggleTheme}
                variant="row"
              />
            )
          )}

          {/* Tarjeta de perfil inferior */}
          <div
            className="sidebar-profile-card"
            onMouseEnter={(e) => openProfileFlyout(e.currentTarget)}
            onMouseLeave={hideTooltip}
          >
            {isCollapsed ? (
              <button
                ref={profileTriggerRef}
                type="button"
                className="sidebar-profile-trigger"
                aria-label={`Perfil de ${userDisplayName}`}
                aria-expanded={Boolean(profileFlyout)}
                aria-controls={profileFlyout ? 'sidebar-profile-flyout' : undefined}
                onMouseEnter={(e) => openProfileFlyout(e.currentTarget)}
                onFocus={(e) => {
                  if (!suppressFocusOpenRef.current) openProfileFlyout(e.currentTarget);
                }}
                onBlur={(e) => {
                  if (!flyoutRef.current?.contains(e.relatedTarget as Node | null)) setProfileFlyout(null);
                }}
                onClick={(e) => openProfileFlyout(e.currentTarget)}
              >
                {profileAvatar}
              </button>
            ) : profileAvatar}
            <div className="sidebar-profile-info">
              <b className="sidebar-profile-name" title={userDisplayName}>
                {userDisplayName}
              </b>
              <small className="sidebar-profile-role" title={profileLabel || userEmail}>
                {profileLabel || userEmail}
              </small>
            </div>
            <button
              type="button"
              className="sidebar-logout-btn"
              aria-label="Cerrar sesión"
              title="Cerrar sesión"
              onClick={signOut}
            >
              <LogOut size={16} />
            </button>
          </div>
        </div>
        {isCollapsed && profileFlyout && (
          <div
            id="sidebar-profile-flyout"
            ref={flyoutRef}
            className="sidebar-flyout-popover sidebar-profile-popover"
            style={{ top: profileFlyout.top }}
            onMouseLeave={() => setProfileFlyout(null)}
            onBlur={(e) => {
              if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setProfileFlyout(null);
            }}
            role="group"
            aria-label="Perfil de usuario"
          >
            <div style={{ padding: '6px 10px 8px 10px', borderBottom: '1px solid var(--vc-sidebar-border)' }}>
              <div style={{ fontWeight: 700, fontSize: 12 }}>{userDisplayName}</div>
              <div style={{ fontSize: 10, color: '#8c8596', marginTop: 2 }}>{userEmail}</div>
              <div style={{ fontSize: 9.5, color: '#a51091', fontWeight: 600, marginTop: 4 }}>
                {profileLabel}
              </div>
            </div>
            {toggleTheme && (
              <button
                type="button"
                className="sidebar-nav-item"
                style={{ width: '100%', marginTop: 3 }}
                onClick={toggleTheme}
              >
                {theme === 'dark' ? <Sun size={15} /> : <Moon size={15} />}
                <span className="sidebar-nav-label">
                  Modo {theme === 'dark' ? 'claro' : 'oscuro'}
                </span>
              </button>
            )}
            <button
              type="button"
              className="sidebar-nav-item"
              style={{ width: '100%', marginTop: 4, color: '#ef4444' }}
              onClick={() => {
                setProfileFlyout(null);
                signOut();
              }}
            >
              <LogOut size={16} />
              <span className="sidebar-nav-label">Cerrar sesión</span>
            </button>
          </div>
        )}
      </aside>

      {/* Tooltip simple flotante en modo compactado */}
      {isCollapsed && tooltip && !activeFlyout && !profileFlyout && (
        <div className="sidebar-tooltip" style={{ top: tooltip.top }} role="tooltip">
          {tooltip.text}
        </div>
      )}
    </>
  );
}
