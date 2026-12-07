/**
 * Femboy Hangout — Legal & Rules Dynamic Renderer (tos.html, privacy.html, rules.html)
 * Supports live preview updates from /admin Studio.
 */
(function () {
  'use strict';

  const { escapeHtml, sanitizeUrl, renderMarkdown } = window.FHMarkdown;
  const params = new URLSearchParams(window.location.search);
  const isPreview = params.get('preview') === '1';

  const state = {
    site: null,
    legal: null,
    docSlug: params.get('doc') || document.body.dataset.doc || 'tos'
  };

  function isExternal(url) {
    return /^https?:\/\//i.test(String(url || '').trim());
  }

  function linkAttrs(url) {
    const safe = sanitizeUrl(url);
    return `href="${escapeHtml(safe)}"${isExternal(safe) ? ' target="_blank" rel="noopener noreferrer"' : ''}`;
  }

  function renderNav(site, doc) {
    const header = document.getElementById('site-header');
    if (!header) return;
    const brandName = (doc && doc.brand) || site?.brand?.name || 'Femboy Hangout';
    const logo = site?.brand?.logo || 'icon.png';

    const links = [
      { label: 'Home', href: 'index.html', slug: 'home' },
      { label: 'Rules', href: 'rules.html', slug: 'rules' },
      { label: 'Terms', href: 'tos.html', slug: 'tos' },
      { label: 'Privacy', href: 'privacy.html', slug: 'privacy' }
    ];

    header.innerHTML = `
      <nav class="nav-bar" aria-label="Document">
        <a href="index.html" class="nav-brand">
          ${logo ? `<img src="${escapeHtml(logo)}" alt="" class="nav-logo" width="34" height="34">` : ''}
          <span>${escapeHtml(brandName)}</span>
        </a>
        <ul class="nav-links">
          ${links
            .map(
              (l) =>
                `<li><a href="${escapeHtml(l.href)}"${l.slug === state.docSlug ? ' class="active" aria-current="page"' : ''}>${escapeHtml(l.label)}</a></li>`
            )
            .join('')}
        </ul>
        <div class="nav-actions">
          <button type="button" class="icon-btn" id="theme-toggle-btn" data-theme-toggle aria-label="Toggle color theme">
            <i class="fas fa-moon" aria-hidden="true"></i>
          </button>
          <a href="index.html" class="btn btn-soft btn-sm nav-discord-btn"><i class="fas fa-arrow-left" aria-hidden="true"></i> Back Home</a>
          <button type="button" class="icon-btn mobile-menu-btn" id="mobile-menu-btn" aria-label="Open menu" aria-expanded="false" aria-controls="mobile-drawer">
            <i class="fas fa-bars" aria-hidden="true"></i>
          </button>
        </div>
      </nav>
      <div class="mobile-drawer" id="mobile-drawer" inert>
        <ul>
          ${links.map((l) => `<li><a href="${escapeHtml(l.href)}"${l.slug === state.docSlug ? ' aria-current="page"' : ''}>${escapeHtml(l.label)}</a></li>`).join('')}
        </ul>
      </div>
    `;

    const themeBtn = document.getElementById('theme-toggle-btn');
    if (themeBtn) themeBtn.addEventListener('click', () => window.FHTheme.toggleMode());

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

  function renderDocument(site, legal, options = {}) {
    state.site = site || state.site;
    state.legal = legal || state.legal;

    window.FHTheme.applyTheme(state.site?.theme, { forceMode: options.forceMode });

    const doc = state.legal?.documents?.[state.docSlug];
    renderNav(state.site, doc);

    const container = document.getElementById('legal-main');
    if (!container) return;

    if (!doc) {
      container.innerHTML = `<div class="card"><h1>Document not found</h1><p style="margin-top:0.6rem;color:var(--ink-secondary)">We couldn't find the requested document. <a href="index.html">Return home</a>.</p></div>`;
      return;
    }

    document.title = `${doc.title} | ${doc.brand || 'Femboy Hangout'}`;
    const descEl = document.querySelector('meta[name="description"]');
    if (descEl && doc.metaDescription) descEl.setAttribute('content', doc.metaDescription);

    const sections = Array.isArray(doc.sections) ? doc.sections : [];
    const iconClean = String(doc.icon || 'fas fa-file-alt').replace(/[^a-zA-Z0-9\s-]/g, '');

    const prevScroll = window.scrollY;
    container.innerHTML = `
      <header class="card legal-header-card">
        <div class="legal-eyebrow">
          <i class="${escapeHtml(iconClean)}" aria-hidden="true"></i>
          <span>${escapeHtml(doc.brand || 'Femboy Hangout')}</span>
        </div>
        <h1>${escapeHtml(doc.title || 'Document')}</h1>
        <div class="legal-meta-row">
          ${doc.lastUpdated ? `<span class="badge"><i class="far fa-calendar" aria-hidden="true"></i> Last updated: ${escapeHtml(doc.lastUpdated)}</span>` : ''}
          <span class="badge badge-accent">${sections.length} section${sections.length === 1 ? '' : 's'}</span>
        </div>
        ${
          doc.summary
            ? `<div class="legal-summary">
                ${doc.summaryLabel ? `<strong>${escapeHtml(doc.summaryLabel)}</strong> ` : ''}${escapeHtml(doc.summary)}
              </div>`
            : ''
        }
      </header>

      ${
        sections.length > 1
          ? `<nav class="card legal-toc" aria-label="Table of contents">
              <h2>Contents</h2>
              <ol>
                ${sections
                  .map((s) => `<li><a href="#${escapeHtml(s.id || '')}">${escapeHtml(s.heading || 'Section')}</a></li>`)
                  .join('')}
              </ol>
            </nav>`
          : ''
      }

      <article class="card legal-body-card prose">
        ${sections
          .map(
            (s) => `
          <section id="${escapeHtml(s.id || '')}">
            <h2>${escapeHtml(s.heading || '')}</h2>
            ${renderMarkdown(s.body || '')}
          </section>
        `
          )
          .join('')}

        ${
          doc.ctaLabel && doc.ctaUrl
            ? `<div class="legal-cta-bar">
                <span style="font-weight:600;color:var(--ink-secondary)">Have questions or need help?</span>
                <a ${linkAttrs(doc.ctaUrl)} class="btn btn-discord">${isExternal(doc.ctaUrl) && doc.ctaUrl.includes('discord') ? '<i class="fab fa-discord" aria-hidden="true"></i>' : '<i class="fas fa-arrow-up-right-from-square" aria-hidden="true"></i>'} ${escapeHtml(doc.ctaLabel)}</a>
              </div>`
            : ''
        }
      </article>
    `;

    const footer = document.getElementById('site-footer');
    if (footer) {
      const supportName = String(state.site?.footer?.supportName || '').trim();
      const supportEmail = String(state.site?.footer?.supportEmail || '').trim();
      const supportHref = supportEmail ? sanitizeUrl(`mailto:${supportEmail}`) : '';
      const supportLabel = supportName ? `Support (${supportName}):` : 'Support:';
      footer.innerHTML = `
        <div class="footer-inner">
          <div>
            <div class="footer-brand-note">${escapeHtml(doc.brand || 'Femboy Hangout')}</div>
            <p class="footer-sub">${escapeHtml(state.site?.footer?.subtext || 'Part of the Femboy Hangout community.')}</p>
            ${
              supportEmail && supportHref !== '#'
                ? `<p class="footer-support"><i class="fas fa-envelope" aria-hidden="true"></i> <span>${escapeHtml(supportLabel)}</span> <a href="${escapeHtml(supportHref)}">${escapeHtml(supportEmail)}</a></p>`
                : ''
            }
          </div>
          <div class="footer-links">
            <a href="index.html">Home</a>
            <a href="index.html#contact">Contact Us</a>
            <a href="rules.html">Rules</a>
            <a href="tos.html">Terms of Service</a>
            <a href="privacy.html">Privacy Policy</a>
            <a href="admin/" class="footer-admin-link"><i class="fas fa-pen-nib" aria-hidden="true"></i> Staff Editor</a>
          </div>
        </div>
      `;
    }

    if (isPreview) {
      if (prevScroll > 0) window.scrollTo(0, prevScroll);
      document.querySelectorAll('a[href]').forEach((a) => {
        const href = (a.getAttribute('href') || '').trim();
        if (!href || href.startsWith('#') || /^mailto:/i.test(href) || isExternal(href)) return;
        a.addEventListener('click', (e) => {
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

  async function init() {
    if (isPreview) {
      window.addEventListener('message', (event) => {
        if (event.origin !== window.location.origin) return;
        const msg = event.data;
        if (!msg || typeof msg !== 'object') return;
        if (msg.type === 'FH_PREVIEW_UPDATE') {
          if (msg.docSlug) state.docSlug = msg.docSlug;
          renderDocument(msg.site || state.site, msg.legal || state.legal, { forceMode: msg.previewMode });
        }
      });
      window.parent.postMessage({ type: 'FH_PREVIEW_READY', page: state.docSlug }, window.location.origin);
    }

    try {
      const [siteRes, legalRes] = await Promise.all([
        fetch('data/site.json'),
        fetch('data/legal.json')
      ]);
      const site = siteRes.ok ? await siteRes.json() : {};
      const legal = legalRes.ok ? await legalRes.json() : { documents: {} };
      if (!state.legal) renderDocument(site, legal);
    } catch (err) {
      console.error('Failed to load legal documents:', err);
    }
  }

  document.addEventListener('DOMContentLoaded', init);
})();
