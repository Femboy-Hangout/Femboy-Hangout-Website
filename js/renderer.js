/**
 * Femboy Hangout — Main Page Dynamic Renderer & Studio Live-Preview Bridge
 */
(function () {
  'use strict';

  const { escapeHtml, sanitizeUrl, renderMarkdown } = window.FHMarkdown;
  const isPreview = new URLSearchParams(window.location.search).get('preview') === '1';

  const state = {
    site: null,
    mediaMap: {},
    forceMode: undefined,
    editClickMode: isPreview,
    selectedSectionId: null,
    announcementFilter: 'all',
    staffFilter: 'all'
  };

  const PLATFORM_META = {
    twitter: { icon: 'fab fa-x-twitter', fallback: 'fab fa-twitter', cls: 'plat-twitter', name: 'Twitter / X' },
    tiktok: { icon: 'fab fa-tiktok', cls: 'plat-tiktok', name: 'TikTok' },
    youtube: { icon: 'fab fa-youtube', cls: 'plat-youtube', name: 'YouTube' },
    bluesky: { icon: 'fas fa-cloud', cls: 'plat-bluesky', name: 'Bluesky' },
    discord: { icon: 'fab fa-discord', cls: 'plat-discord', name: 'Discord' },
    instagram: { icon: 'fab fa-instagram', cls: 'plat-instagram', name: 'Instagram' },
    reddit: { icon: 'fab fa-reddit-alien', cls: 'plat-reddit', name: 'Reddit' },
    github: { icon: 'fab fa-github', cls: 'plat-github', name: 'GitHub' },
    twitch: { icon: 'fab fa-twitch', cls: 'plat-twitch', name: 'Twitch' },
    kofi: { icon: 'fas fa-mug-hot', cls: 'plat-kofi', name: 'Ko-fi' },
    custom: { icon: 'fas fa-globe', cls: 'plat-custom', name: 'Website' }
  };

  const SECTION_TYPE_LABELS = {
    hero: 'Hero & Mission',
    announcements: 'Announcements & Events',
    games: 'Games & Servers',
    community: 'Discord, Bots & Tools',
    support_shop: 'Support, Perks & Merch',
    staff: 'Staff Directory',
    rules_legal: 'Rules & Legal',
    applications: 'Applications',
    socials: 'Socials',
    custom: 'Custom Content'
  };

  function resolveAsset(src) {
    if (!src) return '';
    if (state.mediaMap && state.mediaMap[src]) return state.mediaMap[src];
    return src;
  }

  function isExternal(url) {
    return /^https?:\/\//i.test(String(url || '').trim());
  }

  function linkAttrs(url) {
    const safe = sanitizeUrl(url);
    return `href="${escapeHtml(safe)}"${isExternal(safe) ? ' target="_blank" rel="noopener noreferrer"' : ''}`;
  }

  function renderIcon(iconClass, fallback = 'fas fa-star') {
    const clean = String(iconClass || fallback).replace(/[^a-zA-Z0-9\s-]/g, '').trim() || fallback;
    return `<i class="${escapeHtml(clean)}" aria-hidden="true"></i>`;
  }

  function renderPlatformIcon(platform) {
    if (platform === 'roblox') {
      return '<svg viewBox="0 0 24 24" width="22" height="22" fill="currentColor" aria-hidden="true"><path d="M5.4 0L0 21.6h18.6L24 2.4H5.4zM15.4 14l-4.7 1.2-1.2-4.7 4.7-1.2 1.2 4.7z"/></svg>';
    }
    if (platform === 'minecraft') return '<i class="fas fa-cube" aria-hidden="true"></i>';
    if (platform === 'steam') return '<i class="fab fa-steam" aria-hidden="true"></i>';
    if (platform === 'vrchat') return '<i class="fas fa-vr-cardboard" aria-hidden="true"></i>';
    return '<i class="fas fa-gamepad" aria-hidden="true"></i>';
  }

  function getInitials(name) {
    const parts = String(name || '?').trim().split(/\s+/).filter(Boolean);
    if (parts.length >= 2) return (parts[0][0] + parts[1][0]).toUpperCase();
    return (parts[0] || '?').slice(0, 2).toUpperCase();
  }

  function statusBadge(status, customLabel) {
    const map = {
      online: { cls: 'badge-online', label: 'Online', dot: true },
      open: { cls: 'badge-open', label: 'Open', dot: true },
      available: { cls: 'badge-open', label: 'Available', dot: false },
      'coming-soon': { cls: 'badge-coming-soon', label: 'Coming Soon', dot: false },
      maintenance: { cls: 'badge-maintenance', label: 'Maintenance', dot: true },
      closed: { cls: 'badge-closed', label: 'Closed', dot: false },
      'sold-out': { cls: 'badge-sold-out', label: 'Sold Out', dot: false }
    };
    const info = map[status] || { cls: '', label: status || '', dot: false };
    const text = customLabel || info.label;
    if (!text) return '';
    return `<span class="badge ${info.cls}">${info.dot ? '<span class="status-dot" aria-hidden="true"></span>' : ''}${escapeHtml(text)}</span>`;
  }

  /* ========================================================================
     Header & Footer
     ======================================================================== */

  function renderHeader(site) {
    const header = document.getElementById('site-header');
    if (!header) return;

    const brand = site.brand || {};
    const nav = site.navigation || {};
    const links = [];

    if (nav.autoFromSections !== false) {
      (site.sections || []).forEach((sec) => {
        if (sec.visible === false || sec.type === 'hero') return;
        const label = sec.navLabel || sec.title || SECTION_TYPE_LABELS[sec.type];
        if (label) links.push({ label, href: `#${sec.id}` });
      });
    }

    (nav.extraLinks || []).forEach((item) => {
      if (item && item.label && item.href) {
        // Avoid duplicating a nav item with the exact same label
        if (!links.some((l) => l.label.toLowerCase() === item.label.toLowerCase())) {
          links.push(item);
        }
      }
    });

    const visibleNavLinks = links.slice(0, 7);
    const logoSrc = resolveAsset(brand.logo || 'icon.png');

    header.innerHTML = `
      <nav class="nav-bar" aria-label="Primary">
        <a href="#home" class="nav-brand">
          ${logoSrc ? `<img src="${escapeHtml(logoSrc)}" alt="" class="nav-logo" width="34" height="34" decoding="async">` : ''}
          <span>${escapeHtml(brand.name || 'Femboy Hangout')}</span>
        </a>
        <ul class="nav-links">
          ${visibleNavLinks
            .map((l) => `<li><a ${linkAttrs(l.href)}>${escapeHtml(l.label)}</a></li>`)
            .join('')}
        </ul>
        <div class="nav-actions">
          ${
            site.theme?.allowModeToggle !== false
              ? `<button type="button" class="icon-btn" id="theme-toggle-btn" data-theme-toggle aria-label="Toggle color theme"><i class="fas fa-moon" aria-hidden="true"></i></button>`
              : ''
          }
          ${
            brand.discordUrl
              ? `<a ${linkAttrs(brand.discordUrl)} class="btn btn-discord btn-sm nav-discord-btn"><i class="fab fa-discord" aria-hidden="true"></i> ${escapeHtml(brand.discordLabel || 'Join Discord')}</a>`
              : ''
          }
          <button type="button" class="icon-btn mobile-menu-btn" id="mobile-menu-btn" aria-label="Open menu" aria-expanded="false" aria-controls="mobile-drawer">
            <i class="fas fa-bars" aria-hidden="true"></i>
          </button>
        </div>
      </nav>
      <div class="mobile-drawer" id="mobile-drawer" inert>
        <ul>
          ${links.map((l) => `<li><a ${linkAttrs(l.href)}>${escapeHtml(l.label)} <i class="fas fa-chevron-right" style="font-size:0.72rem;opacity:0.5" aria-hidden="true"></i></a></li>`).join('')}
          ${
            brand.discordUrl
              ? `<li style="margin-top:0.5rem"><a ${linkAttrs(brand.discordUrl)} class="btn btn-discord btn-block"><i class="fab fa-discord" aria-hidden="true"></i> ${escapeHtml(brand.discordLabel || 'Join Discord')}</a></li>`
              : ''
          }
        </ul>
      </div>
    `;

    const themeBtn = document.getElementById('theme-toggle-btn');
    if (themeBtn) {
      themeBtn.addEventListener('click', () => window.FHTheme.toggleMode());
    }

    const menuBtn = document.getElementById('mobile-menu-btn');
    const drawer = document.getElementById('mobile-drawer');
    if (menuBtn && drawer) {
      const setDrawerOpen = (open, restoreFocus = false) => {
        drawer.classList.toggle('open', open);
        drawer.inert = !open;
        menuBtn.setAttribute('aria-expanded', String(open));
        menuBtn.setAttribute('aria-label', open ? 'Close menu' : 'Open menu');
        menuBtn.innerHTML = open
          ? '<i class="fas fa-times" aria-hidden="true"></i>'
          : '<i class="fas fa-bars" aria-hidden="true"></i>';
        if (!open && restoreFocus) menuBtn.focus();
      };

      menuBtn.addEventListener('click', (e) => {
        e.stopPropagation();
        setDrawerOpen(!drawer.classList.contains('open'));
      });
      drawer.querySelectorAll('a').forEach((a) => {
        a.addEventListener('click', () => setDrawerOpen(false));
      });
      drawer.addEventListener('keydown', (e) => {
        if (e.key === 'Escape') setDrawerOpen(false, true);
      });
    }
  }

  function renderFooter(site) {
    const footer = document.getElementById('site-footer');
    if (!footer) return;
    const f = site.footer || {};
    const links = f.links || [];
    const supportName = String(f.supportName || '').trim();
    const supportEmail = String(f.supportEmail || '').trim();
    const supportHref = supportEmail ? sanitizeUrl(`mailto:${supportEmail}`) : '';
    const supportLabel = supportName ? `Support (${supportName}):` : 'Support:';

    footer.innerHTML = `
      <div class="footer-inner">
        <div>
          <div class="footer-brand-note">${escapeHtml(f.message || 'Enjoy yourselves and have fun :)')}</div>
          ${f.subtext ? `<p class="footer-sub">${escapeHtml(f.subtext)}</p>` : ''}
          ${
            supportEmail && supportHref !== '#'
              ? `<p class="footer-support"><i class="fas fa-envelope" aria-hidden="true"></i> <span>${escapeHtml(supportLabel)}</span> <a href="${escapeHtml(supportHref)}">${escapeHtml(supportEmail)}</a></p>`
              : ''
          }
        </div>
        <div class="footer-links">
          ${links.map((l) => `<a ${linkAttrs(l.href)}>${escapeHtml(l.label)}</a>`).join('')}
          ${
            f.showAdminLink !== false
              ? `<a href="admin/" class="footer-admin-link"><i class="fas fa-pen-nib" aria-hidden="true"></i> Staff Editor</a>`
              : ''
          }
        </div>
      </div>
    `;
  }

  /* ========================================================================
     Section Renderers
     ======================================================================== */

  function renderHero(sec) {
    const imgSrc = sec.showImage !== false && sec.image ? resolveAsset(sec.image) : '';
    const primary = sec.primaryButton || {};
    const secondary = sec.secondaryButton || {};
    const primaryCls = primary.style === 'primary' ? 'btn-primary' : primary.style === 'soft' ? 'btn-soft' : 'btn-discord';
    const secondaryCls = secondary.style === 'primary' ? 'btn-primary' : secondary.style === 'outline' ? 'btn-outline' : 'btn-soft';

    return `
      <section id="${escapeHtml(sec.id)}" class="site-section hero-section" data-section-id="${escapeHtml(sec.id)}" data-section-label="Edit: ${escapeHtml(sec.navLabel || 'Hero')}">
        <div class="container">
          <div class="hero-card">
            <div class="hero-grid ${imgSrc ? '' : 'no-image'}">
              <div class="hero-copy">
                <h1 class="hero-title">${escapeHtml(sec.headline || 'Welcome to Femboy Hangout')}</h1>
                ${sec.subtitle ? `<p class="hero-subtitle">${escapeHtml(sec.subtitle)}</p>` : ''}
                <div class="hero-actions">
                  ${
                    primary.label && primary.url
                      ? `<a ${linkAttrs(primary.url)} class="btn ${primaryCls} btn-lg">${renderIcon(primary.icon, 'fab fa-discord')} ${escapeHtml(primary.label)}</a>`
                      : ''
                  }
                  ${
                    secondary.label && secondary.url
                      ? `<a ${linkAttrs(secondary.url)} class="btn ${secondaryCls} btn-lg">${renderIcon(secondary.icon, 'fas fa-compass')} ${escapeHtml(secondary.label)}</a>`
                      : ''
                  }
                </div>
                ${
                  sec.mission
                    ? `<div class="hero-mission">
                        ${sec.missionLabel ? `<div class="hero-mission-label">${escapeHtml(sec.missionLabel)}</div>` : ''}
                        <p>${escapeHtml(sec.mission)}</p>
                      </div>`
                    : ''
                }
              </div>
              ${
                imgSrc
                  ? `<div class="hero-visual">
                      <div class="hero-avatar-frame">
                        <img src="${escapeHtml(imgSrc)}" alt="${escapeHtml(sec.headline || 'Femboy Hangout')}" width="260" height="260" fetchpriority="high" decoding="async">
                      </div>
                    </div>`
                  : ''
              }
            </div>
            ${
              Array.isArray(sec.highlights) && sec.highlights.length
                ? `<div class="hero-highlights">
                    ${sec.highlights
                      .filter(Boolean)
                      .map((item) => `<span class="hero-highlight-item"><span class="hero-highlight-dot" aria-hidden="true"></span>${escapeHtml(item)}</span>`)
                      .join('')}
                  </div>`
                : ''
            }
          </div>
        </div>
      </section>
    `;
  }

  function renderAnnouncements(sec) {
    const items = Array.isArray(sec.items) ? sec.items : [];
    const kinds = Array.from(new Set(items.map((it) => it.kind || 'announcement')));
    const currentFilter = kinds.includes(state.announcementFilter) ? state.announcementFilter : 'all';

    const filtered = items
      .filter((it) => currentFilter === 'all' || (it.kind || 'announcement') === currentFilter)
      .toSorted((a, b) => Number(Boolean(b.pinned)) - Number(Boolean(a.pinned)));

    const kindLabel = { announcement: 'Announcement', event: 'Event', update: 'Update' };

    return `
      <section id="${escapeHtml(sec.id)}" class="site-section" data-section-id="${escapeHtml(sec.id)}" data-section-label="Edit: ${escapeHtml(sec.title || 'Announcements')}">
        <div class="container">
          <div class="section-head">
            <div class="section-head-text">
              <h2 class="section-title">${escapeHtml(sec.title || 'Announcements & Events')}</h2>
              ${sec.subtitle ? `<p class="section-subtitle">${escapeHtml(sec.subtitle)}</p>` : ''}
            </div>
            ${
              kinds.length > 1
                ? `<div class="filter-tabs" role="tablist" aria-label="Filter announcements">
                    <button type="button" role="tab" aria-selected="${currentFilter === 'all'}" tabindex="${currentFilter === 'all' ? '0' : '-1'}" class="filter-tab ${currentFilter === 'all' ? 'active' : ''}" data-ann-filter="all">All</button>
                    ${kinds
                      .map(
                        (k) =>
                          `<button type="button" role="tab" aria-selected="${currentFilter === k}" tabindex="${currentFilter === k ? '0' : '-1'}" class="filter-tab ${currentFilter === k ? 'active' : ''}" data-ann-filter="${escapeHtml(k)}">${escapeHtml(kindLabel[k] || k)}s</button>`
                      )
                      .join('')}
                  </div>`
                : ''
            }
          </div>
          <div class="announcements-grid">
            ${
              filtered.length
                ? filtered
                    .map(
                      (item) => `
                  <article class="card card-interactive announcement-card ${item.pinned ? 'pinned' : ''}">
                    <div class="announcement-meta">
                      <div class="announcement-tags">
                        ${item.pinned ? '<span class="badge badge-accent"><i class="fas fa-thumbtack" aria-hidden="true"></i> Pinned</span>' : ''}
                        ${item.tag ? `<span class="badge ${item.kind === 'event' ? 'badge-secondary' : ''}">${escapeHtml(item.tag)}</span>` : ''}
                      </div>
                      ${item.date ? `<span class="announcement-date">${escapeHtml(item.date)}</span>` : ''}
                    </div>
                    <h3>${escapeHtml(item.title || 'Untitled update')}</h3>
                    ${item.summary ? `<p>${escapeHtml(item.summary)}</p>` : ''}
                    ${
                      item.linkLabel && item.linkUrl
                        ? `<a ${linkAttrs(item.linkUrl)} class="announcement-link">${escapeHtml(item.linkLabel)} <i class="fas fa-arrow-right" aria-hidden="true"></i></a>`
                        : ''
                    }
                  </article>
                `
                    )
                    .join('')
                : '<p class="section-subtitle">No announcements in this category yet.</p>'
            }
          </div>
        </div>
      </section>
    `;
  }

  function renderGames(sec) {
    const games = Array.isArray(sec.games) ? sec.games : [];

    return `
      <section id="${escapeHtml(sec.id)}" class="site-section" data-section-id="${escapeHtml(sec.id)}" data-section-label="Edit: ${escapeHtml(sec.title || 'Games & Servers')}">
        <div class="container">
          <div class="section-head">
            <div class="section-head-text">
              <h2 class="section-title">${escapeHtml(sec.title || 'Games & Servers')}</h2>
              ${sec.subtitle ? `<p class="section-subtitle">${escapeHtml(sec.subtitle)}</p>` : ''}
            </div>
          </div>
          <div class="games-grid">
            ${games
              .map((game, gi) => {
                const banner = resolveAsset(game.bannerImage);
                const addresses = Array.isArray(game.addresses) ? game.addresses : [];
                const modes = Array.isArray(game.modes) ? game.modes : [];
                const links = Array.isArray(game.links) ? game.links : [];
                const platformName = (game.platform || 'custom').toUpperCase();
                const safeSecId = String(sec.id || 'games').replace(/[^a-zA-Z0-9_-]/g, '');

                return `
                  <article class="card card-interactive game-card">
                    ${banner ? `<div class="game-banner"><img src="${escapeHtml(banner)}" alt="${escapeHtml(game.name)} banner" loading="lazy" decoding="async"></div>` : ''}
                    <div class="game-header">
                      <div class="game-title-wrap">
                        <div class="game-platform-icon ${escapeHtml(game.platform || 'custom')}">
                          ${renderPlatformIcon(game.platform)}
                        </div>
                        <div>
                          <div class="game-platform-label">${escapeHtml(platformName)}</div>
                          <h3>${escapeHtml(game.name || 'Game Server')}</h3>
                        </div>
                      </div>
                      ${statusBadge(game.status, game.statusLabel)}
                    </div>
                    ${game.description ? `<p class="game-desc">${escapeHtml(game.description)}</p>` : ''}
                    ${
                      addresses.length
                        ? `<div class="address-list">
                            ${addresses
                              .map((addr, ai) => {
                                const targetId = `copy-addr-${safeSecId}-${gi}-${ai}`;
                                const addrText = addr.address || '';
                                const addrLabel = addr.label || 'Server IP';
                                return `
                              <div class="address-copy-wrap">
                                <button type="button" class="address-row" command="--copy" commandfor="${escapeHtml(targetId)}" data-copy-address="${escapeHtml(addrText)}" aria-label="Copy ${escapeHtml(addrLabel)} address ${escapeHtml(addrText)}">
                                  <div class="address-info">
                                    <div class="address-label-row">
                                      <span>${escapeHtml(addrLabel)}</span>
                                      ${addr.version ? `<span>· ${escapeHtml(addr.version)}</span>` : ''}
                                    </div>
                                    <div class="address-value">
                                      <code id="${escapeHtml(targetId)}">${escapeHtml(addrText)}</code>
                                      ${addr.port ? `<span class="port-chip">Port ${escapeHtml(addr.port)}</span>` : ''}
                                    </div>
                                  </div>
                                  <span class="copy-pill"><i class="far fa-copy copy-pill-icon" aria-hidden="true"></i> <span class="copy-pill-text">Copy IP</span></span>
                                </button>
                                <span class="sr-only" role="status"></span>
                              </div>
                            `;
                              })
                              .join('')}
                          </div>`
                        : ''
                    }
                    ${
                      modes.length
                        ? `<div class="modes-list">
                            ${modes
                              .map(
                                (mode) => `
                              <div class="mode-item">
                                <div class="mode-icon">${renderIcon(mode.icon, 'fas fa-star')}</div>
                                <div class="mode-text">
                                  <h4>${escapeHtml(mode.name || 'Gamemode')}</h4>
                                  ${mode.description ? `<p>${escapeHtml(mode.description)}</p>` : ''}
                                </div>
                              </div>
                            `
                              )
                              .join('')}
                          </div>`
                        : ''
                    }
                    ${
                      links.length
                        ? `<div class="game-footer">
                            ${links
                              .map((lnk) => {
                                if (lnk.style === 'primary') {
                                  return `<a ${linkAttrs(lnk.url)} class="btn btn-primary btn-sm">${escapeHtml(lnk.label)} <i class="fas fa-arrow-up-right-from-square" style="font-size:0.75rem" aria-hidden="true"></i></a>`;
                                }
                                if (lnk.style === 'soft') {
                                  return `<a ${linkAttrs(lnk.url)} class="btn btn-soft btn-sm">${escapeHtml(lnk.label)}</a>`;
                                }
                                return `<a ${linkAttrs(lnk.url)} class="game-text-link">${escapeHtml(lnk.label)}</a>`;
                              })
                              .join('')}
                          </div>`
                        : ''
                    }
                  </article>
                `;
              })
              .join('')}
          </div>
        </div>
      </section>
    `;
  }

  function renderCommunity(sec) {
    const items = Array.isArray(sec.items) ? sec.items : [];
    return `
      <section id="${escapeHtml(sec.id)}" class="site-section" data-section-id="${escapeHtml(sec.id)}" data-section-label="Edit: ${escapeHtml(sec.title || 'Community')}">
        <div class="container">
          <div class="section-head">
            <div class="section-head-text">
              <h2 class="section-title">${escapeHtml(sec.title || 'Discord, Bots & Tools')}</h2>
              ${sec.subtitle ? `<p class="section-subtitle">${escapeHtml(sec.subtitle)}</p>` : ''}
            </div>
          </div>
          <div class="community-grid">
            ${items
              .map(
                (item) => `
              <article class="card card-interactive community-card">
                <div class="community-top">
                  <div class="community-icon ${escapeHtml(item.category || '')}">${renderIcon(item.icon, 'fas fa-star')}</div>
                  ${item.badge ? `<span class="badge">${escapeHtml(item.badge)}</span>` : ''}
                </div>
                <h3>${escapeHtml(item.name || 'Community Offering')}</h3>
                ${item.description ? `<p>${escapeHtml(item.description)}</p>` : ''}
                ${
                  item.ctaLabel && item.url
                    ? `<div><a ${linkAttrs(item.url)} class="btn ${item.category === 'discord' ? 'btn-discord' : 'btn-soft'} btn-sm">${escapeHtml(item.ctaLabel)} <i class="fas fa-arrow-right" style="font-size:0.75rem" aria-hidden="true"></i></a></div>`
                    : ''
                }
              </article>
            `
              )
              .join('')}
          </div>
        </div>
      </section>
    `;
  }

  function renderSupportShop(sec) {
    const btn = sec.primaryButton || {};
    const btn2 = sec.secondaryButton || {};
    const perks = Array.isArray(sec.perks) ? sec.perks : [];
    const merch = Array.isArray(sec.merch) ? sec.merch : [];

    const btnClass = (style, fallback) => {
      if (style === 'primary') return 'btn-primary';
      if (style === 'kofi') return 'btn-kofi';
      if (style === 'discord') return 'btn-discord';
      if (style === 'soft') return 'btn-soft';
      return fallback;
    };

    return `
      <section id="${escapeHtml(sec.id)}" class="site-section" data-section-id="${escapeHtml(sec.id)}" data-section-label="Edit: ${escapeHtml(sec.title || 'Support & Store')}">
        <div class="container">
          <div class="support-banner">
            <div>
              <h2>${escapeHtml(sec.title || 'Support & Store')}</h2>
              ${sec.subtitle ? `<p class="support-lead">${escapeHtml(sec.subtitle)}</p>` : ''}
              ${sec.description ? `<p class="support-desc">${escapeHtml(sec.description)}</p>` : ''}
            </div>
            <div class="support-cta-group">
              ${
                btn.label && btn.url
                  ? `<a ${linkAttrs(btn.url)} class="btn ${btnClass(btn.style, 'btn-primary')} btn-lg">${renderIcon(btn.icon, 'fas fa-bag-shopping')} ${escapeHtml(btn.label)}</a>`
                  : ''
              }
              ${
                btn2.label && btn2.url
                  ? `<a ${linkAttrs(btn2.url)} class="btn ${btnClass(btn2.style, 'btn-kofi')} btn-lg">${renderIcon(btn2.icon, 'fas fa-mug-hot')} ${escapeHtml(btn2.label)}</a>`
                  : ''
              }
            </div>
          </div>

          ${
            perks.length || merch.length
              ? `<div class="support-extras-grid">
                  ${perks
                    .map(
                      (perk) => `
                    <article class="card card-interactive perk-card">
                      <div class="perk-header">
                        <div>
                          ${perk.badge ? `<span class="badge badge-accent" style="margin-bottom:0.45rem">${escapeHtml(perk.badge)}</span>` : ''}
                          <h3>${escapeHtml(perk.name || 'Supporter Tier')}</h3>
                        </div>
                        ${perk.price ? `<span class="perk-price">${escapeHtml(perk.price)}</span>` : ''}
                      </div>
                      ${perk.description ? `<p>${escapeHtml(perk.description)}</p>` : ''}
                      ${
                        Array.isArray(perk.features) && perk.features.length
                          ? `<ul class="perk-features">
                              ${perk.features
                                .filter(Boolean)
                                .map((f) => `<li><i class="fas fa-check" aria-hidden="true"></i><span>${escapeHtml(f)}</span></li>`)
                                .join('')}
                            </ul>`
                          : ''
                      }
                      ${
                        perk.ctaLabel && perk.url
                          ? `<div><a ${linkAttrs(perk.url)} class="btn btn-primary btn-sm">${escapeHtml(perk.ctaLabel)}</a></div>`
                          : ''
                      }
                    </article>
                  `
                    )
                    .join('')}
                  ${merch
                    .map((item) => {
                      const img = resolveAsset(item.image);
                      const disabled = item.status === 'sold-out';
                      return `
                      <article class="card card-interactive merch-card">
                        ${img ? `<div class="merch-thumb"><img src="${escapeHtml(img)}" alt="${escapeHtml(item.name)}" loading="lazy" decoding="async"></div>` : ''}
                        <div class="merch-header">
                          <div>
                            ${statusBadge(item.status)}
                            <h3 style="margin-top:0.4rem">${escapeHtml(item.name || 'Merch Item')}</h3>
                          </div>
                          ${item.price ? `<span class="merch-price">${escapeHtml(item.price)}</span>` : ''}
                        </div>
                        ${item.description ? `<p>${escapeHtml(item.description)}</p>` : ''}
                        ${
                          item.ctaLabel && item.url
                            ? `<div style="margin-top:auto"><a ${linkAttrs(item.url)} class="btn btn-soft btn-sm ${disabled ? 'btn-disabled' : ''}">${escapeHtml(item.ctaLabel)}</a></div>`
                            : ''
                        }
                      </article>
                    `;
                    })
                    .join('')}
                </div>`
              : ''
          }
        </div>
      </section>
    `;
  }

  function renderStaff(sec) {
    const members = Array.isArray(sec.members) ? sec.members : [];
    const groups = Array.from(new Set(members.map((m) => (m.group || '').trim()).filter(Boolean)));
    const activeGroup = groups.includes(state.staffFilter) ? state.staffFilter : 'all';
    const filtered = members.filter((m) => activeGroup === 'all' || (m.group || '').trim() === activeGroup);

    return `
      <section id="${escapeHtml(sec.id)}" class="site-section" data-section-id="${escapeHtml(sec.id)}" data-section-label="Edit: ${escapeHtml(sec.title || 'Staff Team')}">
        <div class="container">
          <div class="section-head">
            <div class="section-head-text">
              <h2 class="section-title">${escapeHtml(sec.title || 'Meet the Team')}</h2>
              ${sec.subtitle ? `<p class="section-subtitle">${escapeHtml(sec.subtitle)}</p>` : ''}
            </div>
            ${
              groups.length > 1
                ? `<div class="filter-tabs" role="tablist" aria-label="Filter staff by group">
                    <button type="button" role="tab" aria-selected="${activeGroup === 'all'}" tabindex="${activeGroup === 'all' ? '0' : '-1'}" class="filter-tab ${activeGroup === 'all' ? 'active' : ''}" data-staff-filter="all">All</button>
                    ${groups
                      .map(
                        (g) =>
                          `<button type="button" role="tab" aria-selected="${activeGroup === g}" tabindex="${activeGroup === g ? '0' : '-1'}" class="filter-tab ${activeGroup === g ? 'active' : ''}" data-staff-filter="${escapeHtml(g)}">${escapeHtml(g)}</button>`
                      )
                      .join('')}
                  </div>`
                : ''
            }
          </div>
          <div class="staff-grid">
            ${filtered
              .map((m) => {
                const avatar = resolveAsset(m.avatar);
                return `
                  <article class="card card-interactive staff-card">
                    <div class="staff-avatar-wrap">
                      ${avatar ? `<img src="${escapeHtml(avatar)}" alt="${escapeHtml(m.name)}" width="68" height="68" loading="lazy" decoding="async">` : `<span>${escapeHtml(getInitials(m.name))}</span>`}
                    </div>
                    <div class="staff-body">
                      <div class="staff-name-row">
                        <h3>${escapeHtml(m.name || 'Team Member')}</h3>
                        ${m.pronouns ? `<span class="staff-pronouns">${escapeHtml(m.pronouns)}</span>` : ''}
                      </div>
                      <div class="staff-role">${escapeHtml(m.role || m.group || 'Volunteer')}</div>
                      ${m.bio ? `<p class="staff-bio">${escapeHtml(m.bio)}</p>` : ''}
                      ${
                        m.linkLabel && m.linkUrl
                          ? `<a ${linkAttrs(m.linkUrl)} class="staff-link">${escapeHtml(m.linkLabel)} <i class="fas fa-arrow-right" style="font-size:0.75rem" aria-hidden="true"></i></a>`
                          : ''
                      }
                    </div>
                  </article>
                `;
              })
              .join('')}
          </div>
        </div>
      </section>
    `;
  }

  function renderRulesLegal(sec) {
    const cards = Array.isArray(sec.cards) ? sec.cards : [];
    return `
      <section id="${escapeHtml(sec.id)}" class="site-section" data-section-id="${escapeHtml(sec.id)}" data-section-label="Edit: ${escapeHtml(sec.title || 'Rules & Policies')}">
        <div class="container">
          <div class="section-head">
            <div class="section-head-text">
              <h2 class="section-title">${escapeHtml(sec.title || 'Rules & Policies')}</h2>
              ${sec.subtitle ? `<p class="section-subtitle">${escapeHtml(sec.subtitle)}</p>` : ''}
            </div>
          </div>
          <div class="rules-grid">
            ${cards
              .map((card) => {
                const isSoon = card.status === 'coming-soon';
                return `
                  <article class="card card-interactive rule-card">
                    <div style="display:flex;align-items:center;justify-content:space-between;gap:0.5rem">
                      <div class="rule-card-icon">${renderIcon(card.icon, 'fas fa-book')}</div>
                      ${isSoon ? statusBadge('coming-soon') : ''}
                    </div>
                    <h3>${escapeHtml(card.title || 'Document')}</h3>
                    ${card.description ? `<p>${escapeHtml(card.description)}</p>` : ''}
                    <div>
                      ${
                        isSoon || !card.url
                          ? `<span class="btn btn-soft btn-sm btn-disabled">${escapeHtml(card.buttonLabel || 'Coming Soon')}</span>`
                          : `<a ${linkAttrs(card.url)} class="btn btn-soft btn-sm">${escapeHtml(card.buttonLabel || 'Read More')} <i class="fas ${isExternal(card.url) ? 'fa-arrow-up-right-from-square' : 'fa-arrow-right'}" style="font-size:0.74rem" aria-hidden="true"></i></a>`
                      }
                    </div>
                  </article>
                `;
              })
              .join('')}
          </div>
        </div>
      </section>
    `;
  }

  function renderApplications(sec) {
    const forms = Array.isArray(sec.forms) ? sec.forms : [];
    return `
      <section id="${escapeHtml(sec.id)}" class="site-section" data-section-id="${escapeHtml(sec.id)}" data-section-label="Edit: ${escapeHtml(sec.title || 'Applications')}">
        <div class="container">
          <div class="section-head">
            <div class="section-head-text">
              <h2 class="section-title">${escapeHtml(sec.title || 'Applications')}</h2>
              ${sec.subtitle ? `<p class="section-subtitle">${escapeHtml(sec.subtitle)}</p>` : ''}
            </div>
          </div>
          <div class="apps-grid">
            ${forms
              .map((form) => {
                const closed = form.status === 'closed';
                return `
                  <article class="card card-interactive app-card">
                    <div class="app-card-top">
                      <div class="rule-card-icon">${renderIcon(form.icon, 'fas fa-clipboard-list')}</div>
                      ${statusBadge(form.status || 'open')}
                    </div>
                    <h3>${escapeHtml(form.title || 'Application')}</h3>
                    ${form.description ? `<p>${escapeHtml(form.description)}</p>` : ''}
                    ${form.note ? `<div class="app-note">${escapeHtml(form.note)}</div>` : ''}
                    <div style="margin-top:0.25rem">
                      ${
                        closed || !form.url
                          ? `<span class="btn btn-soft btn-block btn-disabled">${escapeHtml(closed ? 'Currently Closed' : form.buttonLabel || 'Unavailable')}</span>`
                          : `<a ${linkAttrs(form.url)} class="btn btn-primary btn-block">${escapeHtml(form.buttonLabel || 'Open Form')} <i class="fas fa-arrow-up-right-from-square" style="font-size:0.78rem" aria-hidden="true"></i></a>`
                      }
                    </div>
                  </article>
                `;
              })
              .join('')}
          </div>
        </div>
      </section>
    `;
  }

  function renderSocials(sec) {
    const links = Array.isArray(sec.links) ? sec.links : [];
    return `
      <section id="${escapeHtml(sec.id)}" class="site-section" data-section-id="${escapeHtml(sec.id)}" data-section-label="Edit: ${escapeHtml(sec.title || 'Socials')}">
        <div class="container">
          <div class="section-head">
            <div class="section-head-text">
              <h2 class="section-title">${escapeHtml(sec.title || 'Follow Our Socials')}</h2>
              ${sec.subtitle ? `<p class="section-subtitle">${escapeHtml(sec.subtitle)}</p>` : ''}
            </div>
          </div>
          <div class="socials-grid">
            ${links
              .map((lnk) => {
                const plat = PLATFORM_META[lnk.platform] || PLATFORM_META.custom;
                return `
                  <a ${linkAttrs(lnk.url)} class="social-card">
                    <span class="social-icon-pill ${plat.cls}">${renderIcon(lnk.icon || plat.icon, plat.icon)}</span>
                    <span class="social-meta">
                      <span class="social-label" style="display:block">${escapeHtml(lnk.label || plat.name)}</span>
                      ${lnk.handle ? `<span class="social-handle" style="display:block">${escapeHtml(lnk.handle)}</span>` : ''}
                    </span>
                    <i class="fas fa-arrow-up-right-from-square social-arrow" aria-hidden="true"></i>
                  </a>
                `;
              })
              .join('')}
          </div>
        </div>
      </section>
    `;
  }

  function renderCustom(sec) {
    const buttons = Array.isArray(sec.buttons) ? sec.buttons : [];
    const layoutClass = sec.layout === 'wide' ? 'wide' : 'centered';
    return `
      <section id="${escapeHtml(sec.id)}" class="site-section" data-section-id="${escapeHtml(sec.id)}" data-section-label="Edit: ${escapeHtml(sec.title || 'Custom Section')}">
        <div class="container">
          <div class="card custom-content-card ${layoutClass}">
            ${sec.title ? `<h2 class="section-title" style="margin-bottom:0.4rem">${escapeHtml(sec.title)}</h2>` : ''}
            ${sec.subtitle ? `<p class="section-subtitle" style="margin-bottom:1.25rem">${escapeHtml(sec.subtitle)}</p>` : ''}
            <div class="prose">${renderMarkdown(sec.markdown || '')}</div>
            ${
              buttons.length
                ? `<div class="custom-actions">
                    ${buttons
                      .filter((b) => b && b.label && b.url)
                      .map((b) => `<a ${linkAttrs(b.url)} class="btn ${b.style === 'soft' ? 'btn-soft' : b.style === 'discord' ? 'btn-discord' : 'btn-primary'}">${escapeHtml(b.label)}</a>`)
                      .join('')}
                  </div>`
                : ''
            }
          </div>
        </div>
      </section>
    `;
  }

  function renderSection(sec) {
    if (!sec || sec.visible === false) return '';
    switch (sec.type) {
      case 'hero': return renderHero(sec);
      case 'announcements': return renderAnnouncements(sec);
      case 'games': return renderGames(sec);
      case 'community': return renderCommunity(sec);
      case 'support_shop': return renderSupportShop(sec);
      case 'staff': return renderStaff(sec);
      case 'rules_legal': return renderRulesLegal(sec);
      case 'applications': return renderApplications(sec);
      case 'socials': return renderSocials(sec);
      case 'custom': return renderCustom(sec);
      default: return '';
    }
  }

  /* ========================================================================
     Full Page Render & Interactivity
     ======================================================================== */

  function renderSite(site, options = {}) {
    state.site = site;
    if ('forceMode' in options) state.forceMode = options.forceMode;

    if (site.meta?.title) document.title = site.meta.title;
    const descEl = document.querySelector('meta[name="description"]');
    if (descEl && site.meta?.description) descEl.setAttribute('content', site.meta.description);

    window.FHTheme.applyTheme(site.theme, { forceMode: state.forceMode });

    const prevScroll = isPreview ? window.scrollY : 0;
    renderHeader(site);

    const main = document.getElementById('site-main');
    if (main) {
      main.innerHTML = (site.sections || []).map(renderSection).join('\n');
    }

    renderFooter(site);
    bindInteractions();
    syncPreviewSelection();
    if (isPreview && prevScroll > 0) window.scrollTo(0, prevScroll);
  }

  const copyTimers = new WeakMap();
  let lastCopyStatus = '';
  let globalListenersBound = false;

  function reportCopyStatus(btn, ok, copiedText) {
    const label = btn.querySelector('.copy-pill-text');
    const icon = btn.querySelector('.copy-pill-icon');
    const live = btn.nextElementSibling;
    clearTimeout(copyTimers.get(btn));
    btn.removeAttribute('data-copied');
    btn.removeAttribute('data-failed');
    btn.classList.remove('copied');

    let announcement = ok ? `Copied ${copiedText}` : 'Copy failed';
    if (announcement === lastCopyStatus) announcement += '\u00A0';
    lastCopyStatus = announcement;

    if (live) live.textContent = '';
    void btn.offsetWidth;

    if (ok) {
      btn.setAttribute('data-copied', '');
      btn.classList.add('copied');
      if (label) label.textContent = 'Copied!';
      if (icon) icon.className = 'fas fa-check copy-pill-icon';
      window.FHTheme.showToast(`Copied ${copiedText} to clipboard`);
    } else {
      btn.setAttribute('data-failed', '');
      if (label) label.textContent = 'Copy failed';
      if (icon) icon.className = 'fas fa-exclamation-circle copy-pill-icon';
      window.FHTheme.showToast(`Server IP: ${copiedText}`);
    }

    if (live) requestAnimationFrame(() => (live.textContent = announcement));

    copyTimers.set(
      btn,
      setTimeout(() => {
        btn.removeAttribute('data-copied');
        btn.removeAttribute('data-failed');
        btn.classList.remove('copied');
        if (label) label.textContent = 'Copy IP';
        if (icon) icon.className = 'far fa-copy copy-pill-icon';
        if (live) live.textContent = '';
      }, 2000)
    );
  }

  async function handleCopyCommand(btn, target) {
    if (!btn || (isPreview && state.editClickMode)) return;
    const text = (target ? target.innerText : btn.dataset.copyAddress || '').trim();
    if (!text) return;
    try {
      await navigator.clipboard.writeText(text);
      reportCopyStatus(btn, true, text);
    } catch {
      reportCopyStatus(btn, false, text);
    }
  }

  function bindGlobalListenersOnce() {
    if (globalListenersBound) return;
    globalListenersBound = true;

    // Invoker Commands (command="--copy") with progressive click fallback when unsupported
    if ('CommandEvent' in window) {
      document.addEventListener(
        'command',
        (event) => {
          if (event.command === '--copy') {
            handleCopyCommand(event.source, event.target);
          }
        },
        true
      );
    } else {
      document.addEventListener('click', (event) => {
        if (event.defaultPrevented) return;
        const btn = event.target.closest('button[command="--copy"]');
        if (!btn) return;
        const target = document.getElementById(btn.getAttribute('commandfor'));
        handleCopyCommand(btn, target);
      });
    }

    // Close mobile drawer on Escape (restoring focus) or outside click
    document.addEventListener('keydown', (e) => {
      if (e.key !== 'Escape') return;
      const drawer = document.getElementById('mobile-drawer');
      const menuBtn = document.getElementById('mobile-menu-btn');
      if (drawer && drawer.classList.contains('open')) {
        drawer.classList.remove('open');
        drawer.inert = true;
        if (menuBtn) {
          menuBtn.setAttribute('aria-expanded', 'false');
          menuBtn.setAttribute('aria-label', 'Open menu');
          menuBtn.innerHTML = '<i class="fas fa-bars" aria-hidden="true"></i>';
          menuBtn.focus();
        }
      }
    });

    document.addEventListener('click', (e) => {
      const drawer = document.getElementById('mobile-drawer');
      const menuBtn = document.getElementById('mobile-menu-btn');
      if (drawer && drawer.classList.contains('open') && !drawer.contains(e.target) && !menuBtn?.contains(e.target)) {
        drawer.classList.remove('open');
        drawer.inert = true;
        if (menuBtn) {
          menuBtn.setAttribute('aria-expanded', 'false');
          menuBtn.setAttribute('aria-label', 'Open menu');
          menuBtn.innerHTML = '<i class="fas fa-bars" aria-hidden="true"></i>';
        }
      }
    });
  }

  function bindTablistKeyboard(tablist, onSelect) {
    const tabs = Array.from(tablist.querySelectorAll('[role="tab"]'));
    if (!tabs.length) return;
    tablist.addEventListener('keydown', (e) => {
      if (!['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(e.key)) return;
      const current = tabs.indexOf(document.activeElement);
      if (current < 0) return;
      e.preventDefault();
      let nextIdx = current;
      if (e.key === 'Home') nextIdx = 0;
      else if (e.key === 'End') nextIdx = tabs.length - 1;
      else if (e.key === 'ArrowRight') nextIdx = (current + 1) % tabs.length;
      else if (e.key === 'ArrowLeft') nextIdx = (current - 1 + tabs.length) % tabs.length;
      onSelect(tabs[nextIdx], true);
    });
  }

  function bindInteractions() {
    bindGlobalListenersOnce();

    // In preview Select mode, prevent native Invoker Command activation while letting the section click-to-edit handler select the section
    if (isPreview) {
      document.querySelectorAll('[data-copy-address]').forEach((btn) => {
        btn.addEventListener('click', (e) => {
          if (state.editClickMode) e.preventDefault();
        });
      });
    }

    // Announcement filter tabs (click + roving-tabindex keyboard nav)
    const selectAnnTab = (btn, refocus = false) => {
      if (isPreview && state.editClickMode) return;
      const val = btn.dataset.annFilter;
      state.announcementFilter = val;
      if (state.site) renderSite(state.site);
      const nextBtn = document.querySelector(`[data-ann-filter="${CSS.escape(val)}"]`);
      if (nextBtn) {
        nextBtn.scrollIntoView({ block: 'nearest', inline: 'nearest' });
        if (refocus) nextBtn.focus();
      }
    };

    document.querySelectorAll('[data-ann-filter]').forEach((btn) => {
      btn.addEventListener('click', (e) => {
        if (isPreview && state.editClickMode) return;
        e.stopPropagation();
        selectAnnTab(btn, false);
      });
    });
    const annTablist = document.querySelector('.filter-tabs[aria-label="Filter announcements"]');
    if (annTablist) bindTablistKeyboard(annTablist, selectAnnTab);

    // Staff group filter tabs (click + roving-tabindex keyboard nav)
    const selectStaffTab = (btn, refocus = false) => {
      if (isPreview && state.editClickMode) return;
      const val = btn.dataset.staffFilter;
      state.staffFilter = val;
      if (state.site) renderSite(state.site);
      const nextBtn = document.querySelector(`[data-staff-filter="${CSS.escape(val)}"]`);
      if (nextBtn) {
        nextBtn.scrollIntoView({ block: 'nearest', inline: 'nearest' });
        if (refocus) nextBtn.focus();
      }
    };

    document.querySelectorAll('[data-staff-filter]').forEach((btn) => {
      btn.addEventListener('click', (e) => {
        if (isPreview && state.editClickMode) return;
        e.stopPropagation();
        selectStaffTab(btn, false);
      });
    });
    const staffTablist = document.querySelector('.filter-tabs[aria-label="Filter staff by group"]');
    if (staffTablist) bindTablistKeyboard(staffTablist, selectStaffTab);

    // Preview click-to-edit bridge & safe internal link interception
    if (isPreview) {
      document.documentElement.classList.toggle('fh-preview-edit', state.editClickMode);
      document.querySelectorAll('[data-section-id]').forEach((secEl) => {
        secEl.addEventListener('click', (e) => {
          if (!state.editClickMode) return;
          e.preventDefault();
          e.stopPropagation();
          const sectionId = secEl.dataset.sectionId;
          state.selectedSectionId = sectionId;
          syncPreviewSelection();
          window.parent.postMessage({ type: 'FH_SECTION_CLICKED', sectionId }, window.location.origin);
        });
      });

      document.querySelectorAll('a[href]').forEach((a) => {
        const href = (a.getAttribute('href') || '').trim();
        if (!href || href.startsWith('#') || /^mailto:/i.test(href) || isExternal(href)) return;
        a.addEventListener('click', (e) => {
          if (state.editClickMode) {
            e.preventDefault();
            return;
          }
          e.preventDefault();
          const clean = href.split('#')[0].replace(/^\.\//, '');
          if (clean.startsWith('admin')) {
            window.FHTheme.showToast('You are already in Studio!');
            return;
          }
          const pageMap = { 'index.html': 'home', 'rules.html': 'rules', 'tos.html': 'tos', 'privacy.html': 'privacy' };
          if (pageMap[clean]) {
            window.parent.postMessage({ type: 'FH_NAVIGATE_PAGE', page: pageMap[clean] }, window.location.origin);
          }
        });
      });
    }
  }

  function syncPreviewSelection() {
    if (!isPreview) return;
    document.documentElement.classList.toggle('fh-preview-edit', state.editClickMode);
    document.querySelectorAll('[data-section-id]').forEach((el) => {
      el.classList.toggle('fh-selected', Boolean(state.editClickMode && el.dataset.sectionId === state.selectedSectionId));
    });
  }

  /* ========================================================================
     Bootstrap & Live Preview Listener
     ======================================================================== */

  async function init() {
    if (isPreview) {
      window.addEventListener('message', (event) => {
        if (event.origin !== window.location.origin) return;
        const msg = event.data;
        if (!msg || typeof msg !== 'object') return;
        if (msg.type === 'FH_PREVIEW_UPDATE' && msg.site) {
          state.mediaMap = msg.mediaMap || {};
          if (typeof msg.editClickMode === 'boolean') state.editClickMode = msg.editClickMode;
          if ('selectedSectionId' in msg) state.selectedSectionId = msg.selectedSectionId;
          renderSite(msg.site, { forceMode: msg.previewMode });
        } else if (msg.type === 'FH_SELECT_SECTION') {
          state.selectedSectionId = msg.sectionId || null;
          syncPreviewSelection();
          if (msg.sectionId) {
            const target = document.querySelector(`[data-section-id="${CSS.escape(msg.sectionId)}"]`);
            if (target) target.scrollIntoView({ behavior: 'smooth', block: 'center' });
          }
        }
      });
      window.parent.postMessage({ type: 'FH_PREVIEW_READY', page: 'home' }, window.location.origin);
    }

    try {
      const res = await fetch('data/site.json');
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const site = await res.json();
      if (!state.site) renderSite(site);
    } catch (err) {
      const main = document.getElementById('site-main');
      if (main && !state.site) {
        main.innerHTML = `<div class="container" style="padding:4rem 1.5rem"><div class="card"><h2>Could not load site content</h2><p style="margin-top:0.5rem;color:var(--ink-secondary)">Make sure the site is served over HTTP/HTTPS (e.g. Cloudflare Workers or a local dev server) so <code>data/site.json</code> can load.</p></div></div>`;
      }
      console.error('Failed to load data/site.json:', err);
    }
  }

  document.addEventListener('DOMContentLoaded', init);
})();
