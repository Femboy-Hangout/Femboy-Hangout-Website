/**
 * Femboy Hangout Studio — Visual Live-Preview Website Editor
 */
(function () {
  'use strict';

  const { escapeHtml } = window.FHMarkdown;
  const Schemas = window.FHSchemas;
  const GitHub = window.FHGithub;

  const DRAFT_KEY = 'fh_studio_draft_v1';
  const GH_CONFIG_KEY = 'fh_studio_gh_config_v1';
  const GH_TOKEN_LOCAL_KEY = 'fh_studio_gh_token_v1';
  const GH_TOKEN_SESSION_KEY = 'fh_studio_gh_token_session_v1';

  const state = {
    site: null,
    legal: null,
    baselineSite: '',
    baselineLegal: '',
    stagedMedia: {}, // repoPath -> { path, base64, dataUrl, name, size }
    publishedMediaPreviews: {}, // repoPath -> dataUrl kept for session while Cloudflare deploys
    activePage: 'home', // 'home' | 'rules' | 'tos' | 'privacy'
    activeSideTab: 'sections', // 'sections' | 'theme' | 'media'
    selectedSectionId: null,
    viewport: 'desktop', // 'desktop' | 'tablet' | 'mobile'
    previewMode: 'light', // 'light' | 'dark'
    editClickMode: true,
    publishMode: 'direct', // 'direct' | 'pr'
    collapsedItems: new Set(),
    undoStack: [],
    redoStack: [],
    lastTypingSnapshotAt: 0,
    pendingImageAssign: null, // callback(repoPath)
    gh: {
      repoString: 'Femboy-Hangout/Femboy-Hangout-Website',
      branch: 'main',
      token: '',
      remember: true,
      user: null
    }
  };

  /* ========================================================================
     Utilities & History (Undo/Redo + Draft Persistence)
     ======================================================================== */

  function deepClone(obj) {
    return structuredClone(obj);
  }

  function snapshotState() {
    return JSON.stringify({
      site: state.site,
      legal: state.legal,
      selectedSectionId: state.selectedSectionId
    });
  }

  function pushUndo(immediate = true) {
    if (!state.site || !state.legal) return;
    const now = Date.now();
    if (!immediate && now - state.lastTypingSnapshotAt < 900) return;
    state.lastTypingSnapshotAt = now;
    const snap = snapshotState();
    if (state.undoStack[state.undoStack.length - 1] !== snap) {
      state.undoStack.push(snap);
      if (state.undoStack.length > 50) state.undoStack.shift();
      state.redoStack = [];
    }
    updateHistoryButtons();
  }

  function reconcileSelectedSection(restoredSnap) {
    if (!state.selectedSectionId) return;
    const sections = state.site?.sections || [];
    if (!sections.some((s) => s.id === state.selectedSectionId)) {
      state.selectedSectionId =
        restoredSnap.selectedSectionId && sections.some((s) => s.id === restoredSnap.selectedSectionId)
          ? restoredSnap.selectedSectionId
          : null;
    }
  }

  function undo() {
    if (!state.undoStack.length) return;
    state.redoStack.push(snapshotState());
    const prev = JSON.parse(state.undoStack.pop());
    state.site = prev.site;
    state.legal = prev.legal;
    reconcileSelectedSection(prev);
    saveDraft();
    updateHistoryButtons();
    updateDirtyBadge();
    renderSidebar();
    syncPreview();
    showToast('Undid last change');
  }

  function redo() {
    if (!state.redoStack.length) return;
    state.undoStack.push(snapshotState());
    const next = JSON.parse(state.redoStack.pop());
    state.site = next.site;
    state.legal = next.legal;
    reconcileSelectedSection(next);
    saveDraft();
    updateHistoryButtons();
    updateDirtyBadge();
    renderSidebar();
    syncPreview();
    showToast('Redid change');
  }

  function updateHistoryButtons() {
    const undoBtn = document.getElementById('undo-btn');
    const redoBtn = document.getElementById('redo-btn');
    if (undoBtn) undoBtn.disabled = state.undoStack.length === 0;
    if (redoBtn) redoBtn.disabled = state.redoStack.length === 0;
  }

  function getChangedFiles() {
    const files = [];
    if (state.site && JSON.stringify(state.site, null, 2) !== state.baselineSite) {
      files.push({
        path: 'data/site.json',
        content: JSON.stringify(state.site, null, 2) + '\n',
        encoding: 'utf-8',
        label: 'Site layout, sections & theme'
      });
    }
    if (state.legal && JSON.stringify(state.legal, null, 2) !== state.baselineLegal) {
      files.push({
        path: 'data/legal.json',
        content: JSON.stringify(state.legal, null, 2) + '\n',
        encoding: 'utf-8',
        label: 'Rules, Terms & Privacy docs'
      });
    }
    Object.values(state.stagedMedia).forEach((m) => {
      files.push({
        path: m.path,
        content: m.base64,
        encoding: 'base64',
        label: `Uploaded image (${Math.max(1, Math.round(m.size / 1024))} KB)`
      });
    });
    return files;
  }

  function updateDirtyBadge() {
    const files = getChangedFiles();
    const pill = document.getElementById('dirty-indicator');
    const text = document.getElementById('dirty-text');
    if (!pill || !text) return;
    if (files.length > 0) {
      pill.classList.add('dirty');
      text.textContent = `${files.length} unsaved file${files.length === 1 ? '' : 's'}`;
    } else {
      pill.classList.remove('dirty');
      text.textContent = 'Up to date';
    }
  }

  function saveDraft() {
    try {
      const files = getChangedFiles();
      if (files.length === 0) {
        localStorage.removeItem(DRAFT_KEY);
      } else {
        localStorage.setItem(
          DRAFT_KEY,
          JSON.stringify({ site: state.site, legal: state.legal, savedAt: Date.now() })
        );
      }
    } catch (_) {
      // ignore quota errors
    }
  }

  let toastTimer;
  function showToast(msg) {
    const el = document.getElementById('studio-toast');
    if (!el) return;
    el.innerHTML = `<i class="fas fa-check-circle" aria-hidden="true"></i><span>${escapeHtml(msg)}</span>`;
    el.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => el.classList.remove('show'), 2500);
  }

  /* ========================================================================
     Live Preview Synchronization
     ======================================================================== */

  function getMediaPreviewMap() {
    const map = Object.assign({}, state.publishedMediaPreviews);
    Object.values(state.stagedMedia).forEach((m) => {
      map[m.path] = m.dataUrl;
    });
    return map;
  }

  function syncPreview() {
    const iframe = document.getElementById('preview-iframe');
    if (!iframe || !iframe.contentWindow || !state.site) return;

    iframe.contentWindow.postMessage(
      {
        type: 'FH_PREVIEW_UPDATE',
        site: state.site,
        legal: state.legal,
        docSlug: state.activePage !== 'home' ? state.activePage : undefined,
        mediaMap: getMediaPreviewMap(),
        previewMode: state.previewMode,
        editClickMode: state.activePage === 'home' ? state.editClickMode : false,
        selectedSectionId: state.selectedSectionId
      },
      window.location.origin
    );
  }

  function scrollPreviewToSection(sectionId) {
    const iframe = document.getElementById('preview-iframe');
    if (!iframe || !iframe.contentWindow) return;
    iframe.contentWindow.postMessage({ type: 'FH_SELECT_SECTION', sectionId }, window.location.origin);
  }

  function switchPage(page) {
    state.activePage = page;
    document.querySelectorAll('[data-page-tab]').forEach((btn) => {
      const active = btn.dataset.pageTab === page;
      btn.classList.toggle('active', active);
      btn.setAttribute('aria-selected', String(active));
      btn.setAttribute('tabindex', active ? '0' : '-1');
    });

    const homeTabs = document.getElementById('home-sidebar-tabs');
    const clickSeg = document.getElementById('click-mode-seg');
    const tip = document.getElementById('preview-tip');
    const urlPill = document.getElementById('preview-url-pill');

    const pageFileMap = {
      home: '../index.html?preview=1',
      rules: '../rules.html?preview=1',
      tos: '../tos.html?preview=1',
      privacy: '../privacy.html?preview=1'
    };

    const urlDisplayMap = {
      home: '/index.html',
      rules: '/rules.html',
      tos: '/tos.html',
      privacy: '/privacy.html'
    };

    if (homeTabs) homeTabs.style.display = page === 'home' ? 'flex' : 'none';
    if (clickSeg) clickSeg.style.display = page === 'home' ? 'inline-flex' : 'none';
    if (urlPill) urlPill.textContent = urlDisplayMap[page] || '/index.html';
    if (tip) {
      tip.textContent =
        page === 'home'
          ? 'Click any section in the preview to jump straight to editing it.'
          : 'Live preview updates as you edit sections on the left.';
    }

    const iframe = document.getElementById('preview-iframe');
    if (iframe) iframe.src = pageFileMap[page] || pageFileMap.home;

    renderSidebar();
  }

  /* ========================================================================
     Reusable DOM Field Builders (No focus-loss on typing!)
     ======================================================================== */

  function el(tag, attrs = {}, children = []) {
    const node = document.createElement(tag);
    Object.entries(attrs).forEach(([k, v]) => {
      if (v === undefined || v === null) return;
      if (k === 'className') node.className = v;
      else if (k === 'text') node.textContent = v;
      else if (k === 'html') node.innerHTML = v;
      else if (k.startsWith('on') && typeof v === 'function') node.addEventListener(k.slice(2).toLowerCase(), v);
      else if (k === 'style' && typeof v === 'object') Object.assign(node.style, v);
      else node.setAttribute(k, String(v));
    });
    (Array.isArray(children) ? children : [children]).forEach((ch) => {
      if (ch === null || ch === undefined || ch === false) return;
      node.appendChild(typeof ch === 'string' ? document.createTextNode(ch) : ch);
    });
    return node;
  }

  function mutateText(setter) {
    pushUndo(false);
    setter();
    saveDraft();
    updateDirtyBadge();
    syncPreview();
  }

  function mutateStructure(setter, reRender = true) {
    pushUndo(true);
    setter();
    saveDraft();
    updateDirtyBadge();
    if (reRender) renderSidebar();
    syncPreview();
  }

  function textField({ label, value, placeholder = '', hint = '', onChange }) {
    const input = el('input', {
      type: 'text',
      className: 'st-input',
      value: value ?? '',
      placeholder
    });
    input.addEventListener('input', (e) => mutateText(() => onChange(e.target.value)));
    return el('div', { className: 'field' }, [
      el('label', {}, [label, hint ? el('span', { className: 'field-hint', text: hint }) : null]),
      input
    ]);
  }

  function textareaField({ label, value, placeholder = '', rows = 3, mono = false, onChange, markdownToolbar = false }) {
    const ta = el('textarea', {
      className: `st-textarea${mono ? ' mono' : ''}`,
      rows,
      placeholder
    });
    ta.value = value ?? '';
    ta.addEventListener('input', (e) => mutateText(() => onChange(e.target.value)));

    const wrap = el('div', { className: 'field' }, [el('label', { text: label })]);

    if (markdownToolbar) {
      const insertMd = (before, after = '', sample = 'text') => {
        const start = ta.selectionStart;
        const end = ta.selectionEnd;
        const selected = ta.value.slice(start, end) || sample;
        ta.value = ta.value.slice(0, start) + before + selected + after + ta.value.slice(end);
        ta.focus();
        ta.selectionStart = start + before.length;
        ta.selectionEnd = start + before.length + selected.length;
        mutateText(() => onChange(ta.value));
      };

      const toolbar = el('div', { className: 'md-toolbar' }, [
        el('button', { type: 'button', className: 'md-tool-btn', text: 'Bold', onClick: () => insertMd('**', '**', 'bold text') }),
        el('button', { type: 'button', className: 'md-tool-btn', text: 'Italic', onClick: () => insertMd('*', '*', 'italic') }),
        el('button', { type: 'button', className: 'md-tool-btn', text: 'Link', onClick: () => insertMd('[', '](https://)', 'link text') }),
        el('button', { type: 'button', className: 'md-tool-btn', text: 'List', onClick: () => insertMd('\n- ', '', 'List item') }),
        el('button', { type: 'button', className: 'md-tool-btn', text: 'Subheading', onClick: () => insertMd('\n### ', '', 'Subheading') }),
        el('button', {
          type: 'button',
          className: 'md-tool-btn',
          text: 'Table',
          onClick: () => insertMd('\n| Column 1 | Column 2 |\n| --- | --- |\n| Value A | Value B |\n', '', '')
        })
      ]);
      wrap.appendChild(toolbar);
    }

    wrap.appendChild(ta);
    return wrap;
  }

  function selectField({ label, value, options, onChange }) {
    const sel = el(
      'select',
      { className: 'st-select' },
      options.map((opt) => {
        const o = el('option', { value: opt.value, text: opt.label });
        if (opt.value === value) o.selected = true;
        return o;
      })
    );
    sel.addEventListener('change', (e) => mutateStructure(() => onChange(e.target.value), false));
    return el('div', { className: 'field' }, [el('label', { text: label }), sel]);
  }

  function iconSelectField({ label, value, onChange }) {
    const opts = Schemas.ICON_OPTIONS.slice();
    if (value && !opts.some((o) => o.value === value)) {
      opts.unshift({ value, label: `Custom (${value})` });
    }
    return selectField({ label, value: value || opts[0].value, options: opts, onChange });
  }

  function toggleField({ label, checked, onChange }) {
    const cb = el('input', { type: 'checkbox', role: 'switch' });
    cb.setAttribute('switch', '');
    cb.checked = Boolean(checked);
    cb.addEventListener('change', (e) => mutateStructure(() => onChange(e.target.checked), false));
    return el('label', { className: 'toggle-row', style: { cursor: 'pointer' } }, [
      el('span', { text: label }),
      el('span', { className: 'switch' }, [cb, el('span', { className: 'switch-slider' })])
    ]);
  }

  function imageField({ label, value, placeholder = 'icon.png or https://...', onChange }) {
    const input = el('input', {
      type: 'text',
      className: 'st-input',
      value: value ?? '',
      placeholder
    });
    input.addEventListener('input', (e) => mutateText(() => onChange(e.target.value)));

    const uploadBtn = el(
      'button',
      {
        type: 'button',
        className: 'st-btn st-btn-soft st-btn-sm',
        title: 'Upload image to assets/uploads/',
        onClick: () => {
          state.pendingImageAssign = (repoPath) => {
            input.value = repoPath;
            mutateStructure(() => onChange(repoPath), false);
          };
          document.getElementById('hidden-image-input').click();
        }
      },
      [el('i', { className: 'fas fa-upload' }), ' Upload']
    );

    return el('div', { className: 'field' }, [
      el('label', { text: label }),
      el('div', { className: 'input-with-btn' }, [input, uploadBtn])
    ]);
  }

  function collapsibleItemBox({ key, title, index, total, onMoveUp, onMoveDown, onDuplicate, onDelete, bodyChildren }) {
    const collapsed = state.collapsedItems.has(key);
    const box = el('div', { className: `item-box${collapsed ? ' collapsed' : ''}` });

    const chevron = el('i', {
      className: `fas ${collapsed ? 'fa-chevron-right' : 'fa-chevron-down'}`,
      style: { fontSize: '0.72rem', color: 'var(--st-ink-muted)' }
    });

    const head = el('div', { className: 'item-box-head' }, [
      el('div', { className: 'item-box-title' }, [chevron, el('span', { text: title || `Item ${index + 1}` })]),
      el('div', { className: 'sec-row-actions' }, [
        onMoveUp
          ? el('button', {
              type: 'button',
              className: 'mini-icon-btn',
              title: 'Move up',
              disabled: index === 0 ? 'disabled' : null,
              onClick: (e) => {
                e.stopPropagation();
                onMoveUp();
              }
            }, [el('i', { className: 'fas fa-arrow-up' })])
          : null,
        onMoveDown
          ? el('button', {
              type: 'button',
              className: 'mini-icon-btn',
              title: 'Move down',
              disabled: index === total - 1 ? 'disabled' : null,
              onClick: (e) => {
                e.stopPropagation();
                onMoveDown();
              }
            }, [el('i', { className: 'fas fa-arrow-down' })])
          : null,
        onDuplicate
          ? el('button', {
              type: 'button',
              className: 'mini-icon-btn',
              title: 'Duplicate',
              onClick: (e) => {
                e.stopPropagation();
                onDuplicate();
              }
            }, [el('i', { className: 'far fa-copy' })])
          : null,
        onDelete
          ? el('button', {
              type: 'button',
              className: 'mini-icon-btn danger',
              title: 'Remove',
              onClick: (e) => {
                e.stopPropagation();
                onDelete();
              }
            }, [el('i', { className: 'fas fa-trash-alt' })])
          : null
      ])
    ]);

    head.addEventListener('click', () => {
      const isNowCollapsed = box.classList.toggle('collapsed');
      if (isNowCollapsed) state.collapsedItems.add(key);
      else state.collapsedItems.delete(key);
      chevron.className = `fas ${isNowCollapsed ? 'fa-chevron-right' : 'fa-chevron-down'}`;
    });

    box.appendChild(head);
    box.appendChild(el('div', { className: 'item-box-body' }, bodyChildren));
    return box;
  }

  function moveInArray(arr, from, to) {
    if (to < 0 || to >= arr.length) return;
    const [item] = arr.splice(from, 1);
    arr.splice(to, 0, item);
  }

  /* ========================================================================
     Sidebar Views: Sections List & Section Inspectors
     ======================================================================== */

  function renderSidebar(resetScroll = false) {
    const container = document.getElementById('sidebar-content');
    if (!container || !state.site || !state.legal) return;
    const prevScroll = resetScroll ? 0 : container.scrollTop;
    container.replaceChildren();

    if (state.activePage !== 'home') {
      renderLegalEditor(container, state.activePage);
      container.scrollTop = prevScroll;
      return;
    }

    if (state.activeSideTab === 'theme') {
      renderThemeBrandTab(container);
    } else if (state.activeSideTab === 'media') {
      renderMediaTab(container);
    } else if (state.selectedSectionId) {
      const sec = (state.site.sections || []).find((s) => s.id === state.selectedSectionId);
      if (sec) renderSectionInspector(container, sec);
      else {
        state.selectedSectionId = null;
        renderSectionsOutline(container);
      }
    } else {
      renderSectionsOutline(container);
    }
    container.scrollTop = prevScroll;
  }

  const GUIDE_DISMISSED_KEY = 'fh_studio_guide_dismissed_v1';

  function isGuideTipDismissed() {
    try {
      return localStorage.getItem(GUIDE_DISMISSED_KEY) === '1';
    } catch (_) {
      return false;
    }
  }

  function renderSectionsOutline(container) {
    const sections = state.site.sections || [];

    if (!isGuideTipDismissed()) {
      const tipCard = el('div', { className: 'guide-tip-card' }, [
        el('div', { className: 'guide-tip-head' }, [
          el('span', {}, [el('i', { className: 'fas fa-circle-question', style: { marginRight: '0.35rem' } }), 'New to the editor?']),
          el('button', {
            type: 'button',
            className: 'mini-icon-btn',
            title: 'Dismiss tip',
            'aria-label': 'Dismiss quick guide tip',
            onClick: () => {
              try { localStorage.setItem(GUIDE_DISMISSED_KEY, '1'); } catch (_) {}
              renderSidebar();
            }
          }, [el('i', { className: 'fas fa-times' })])
        ]),
        el('p', {
          text: 'Edits update the live preview immediately and stay as a local draft until you click Publish to push them to GitHub & Cloudflare.'
        }),
        el('div', {}, [
          el('button', {
            type: 'button',
            className: 'st-btn st-btn-sm',
            onClick: () => openModal('modal-help')
          }, [el('i', { className: 'fas fa-book-open' }), ' Open Admin Guide'])
        ])
      ]);
      container.appendChild(tipCard);
    }

    const head = el('div', { className: 'panel-head-row' }, [
      el('div', { className: 'panel-heading', text: 'Page Sections' }),
      el(
        'button',
        {
          type: 'button',
          className: 'st-btn st-btn-primary st-btn-sm',
          onClick: openAddSectionModal
        },
        [el('i', { className: 'fas fa-plus' }), ' Add Section']
      )
    ]);

    container.appendChild(head);
    container.appendChild(
      el('p', {
        className: 'panel-help',
        text: 'Drag sections to reorder, toggle the eye icon to hide/show, or click a section to customize its cards, text, and links.'
      })
    );

    const list = el('div', { className: 'section-list' });
    let draggedIndex = null;

    sections.forEach((sec, idx) => {
      const meta = Schemas.getSectionMeta(sec.type);
      const row = el('div', {
        className: `sec-row${sec.visible === false ? ' hidden-sec' : ''}`,
        draggable: 'true'
      });

      row.addEventListener('dragstart', (e) => {
        draggedIndex = idx;
        row.classList.add('dragging');
        e.dataTransfer.effectAllowed = 'move';
      });
      row.addEventListener('dragend', () => {
        draggedIndex = null;
        row.classList.remove('dragging');
        list.querySelectorAll('.drag-over').forEach((n) => n.classList.remove('drag-over'));
      });
      row.addEventListener('dragover', (e) => {
        e.preventDefault();
        if (draggedIndex !== null && draggedIndex !== idx) row.classList.add('drag-over');
      });
      row.addEventListener('dragleave', () => row.classList.remove('drag-over'));
      row.addEventListener('drop', (e) => {
        e.preventDefault();
        row.classList.remove('drag-over');
        if (draggedIndex === null || draggedIndex === idx) return;
        const from = draggedIndex;
        mutateStructure(() => moveInArray(sections, from, idx));
      });

      const title = sec.title || sec.headline || sec.navLabel || meta.label;
      const mainBtn = el(
        'button',
        {
          type: 'button',
          className: 'sec-row-main',
          onClick: () => {
            state.selectedSectionId = sec.id;
            renderSidebar();
            scrollPreviewToSection(sec.id);
          }
        },
        [
          el('span', { className: 'sec-type-icon' }, [el('i', { className: meta.icon })]),
          el('div', { style: { minWidth: 0 } }, [
            el('div', { className: 'sec-row-title', text: title }),
            el('div', { className: 'sec-row-sub', text: `${meta.label}${sec.visible === false ? ' · Hidden' : ''}` })
          ])
        ]
      );

      const actions = el('div', { className: 'sec-row-actions' }, [
        el(
          'button',
          {
            type: 'button',
            className: 'mini-icon-btn',
            title: sec.visible === false ? 'Show section' : 'Hide section',
            onClick: () => mutateStructure(() => (sec.visible = sec.visible === false))
          },
          [el('i', { className: `fas ${sec.visible === false ? 'fa-eye-slash' : 'fa-eye'}` })]
        ),
        el(
          'button',
          {
            type: 'button',
            className: 'mini-icon-btn',
            title: 'Move up',
            disabled: idx === 0 ? 'disabled' : null,
            onClick: () => mutateStructure(() => moveInArray(sections, idx, idx - 1))
          },
          [el('i', { className: 'fas fa-arrow-up' })]
        ),
        el(
          'button',
          {
            type: 'button',
            className: 'mini-icon-btn',
            title: 'Move down',
            disabled: idx === sections.length - 1 ? 'disabled' : null,
            onClick: () => mutateStructure(() => moveInArray(sections, idx, idx + 1))
          },
          [el('i', { className: 'fas fa-arrow-down' })]
        )
      ]);

      row.appendChild(el('span', { className: 'drag-handle', title: 'Drag to reorder' }, [el('i', { className: 'fas fa-grip-vertical' })]));
      row.appendChild(mainBtn);
      row.appendChild(actions);
      list.appendChild(row);
    });

    container.appendChild(list);
  }

  function renderSectionInspector(container, sec) {
    const meta = Schemas.getSectionMeta(sec.type);

    const header = el('div', { className: 'inspector-header' }, [
      el(
        'button',
        {
          type: 'button',
          className: 'back-btn',
          onClick: () => {
            state.selectedSectionId = null;
            renderSidebar();
            syncPreview();
          }
        },
        [el('i', { className: 'fas fa-arrow-left' }), ' All Sections']
      ),
      el('div', { className: 'sec-row-actions' }, [
        el(
          'button',
          {
            type: 'button',
            className: 'st-btn st-btn-sm',
            title: 'Duplicate section',
            onClick: () => {
              mutateStructure(() => {
                const copy = deepClone(sec);
                copy.id = Schemas.uid(sec.type);
                const idx = state.site.sections.indexOf(sec);
                state.site.sections.splice(idx + 1, 0, copy);
                state.selectedSectionId = copy.id;
              });
              showToast('Duplicated section');
            }
          },
          [el('i', { className: 'far fa-copy' })]
        ),
        el(
          'button',
          {
            type: 'button',
            className: 'st-btn st-btn-danger st-btn-sm',
            title: 'Delete section',
            onClick: () => {
              if (!confirm(`Delete the "${sec.title || sec.headline || meta.label}" section? You can always Undo.`)) return;
              mutateStructure(() => {
                const idx = state.site.sections.indexOf(sec);
                if (idx >= 0) state.site.sections.splice(idx, 1);
                state.selectedSectionId = null;
              });
            }
          },
          [el('i', { className: 'fas fa-trash-alt' })]
        )
      ])
    ]);

    container.appendChild(header);

    // Common section settings card
    const baseFields = [
      el('div', { className: 'field-card-head' }, [
        el('div', { className: 'field-card-title' }, [el('i', { className: meta.icon, style: { color: 'var(--st-accent)' } }), meta.label])
      ]),
      toggleField({
        label: 'Visible on website',
        checked: sec.visible !== false,
        onChange: (val) => (sec.visible = val)
      }),
      el('div', { className: 'field-row' }, [
        textField({ label: 'Nav Link Label', value: sec.navLabel, placeholder: meta.label, onChange: (v) => (sec.navLabel = v) }),
        textField({
          label: 'Anchor ID',
          value: sec.id,
          placeholder: 'games',
          onChange: (v) => {
            const clean = v.replace(/[^a-zA-Z0-9_-]/g, '');
            const nextId = clean || sec.id || Schemas.uid(sec.type);
            if (state.selectedSectionId === sec.id) state.selectedSectionId = nextId;
            sec.id = nextId;
          }
        })
      ])
    ];

    if (sec.type !== 'hero') {
      baseFields.push(
        textField({ label: 'Section Heading', value: sec.title, onChange: (v) => (sec.title = v) }),
        textareaField({ label: 'Section Subtitle', value: sec.subtitle, rows: 2, onChange: (v) => (sec.subtitle = v) })
      );
    }

    container.appendChild(el('div', { className: 'field-group' }, [el('div', { className: 'field-card' }, baseFields)]));

    // Type-specific fields
    switch (sec.type) {
      case 'hero': renderHeroInspector(container, sec); break;
      case 'announcements': renderAnnouncementsInspector(container, sec); break;
      case 'games': renderGamesInspector(container, sec); break;
      case 'community': renderCommunityInspector(container, sec); break;
      case 'support_shop': renderSupportShopInspector(container, sec); break;
      case 'staff': renderStaffInspector(container, sec); break;
      case 'rules_legal': renderRulesLegalInspector(container, sec); break;
      case 'applications': renderApplicationsInspector(container, sec); break;
      case 'socials': renderSocialsInspector(container, sec); break;
      case 'custom': renderCustomInspector(container, sec); break;
    }
  }

  function renderHeroInspector(container, sec) {
    sec.primaryButton = sec.primaryButton || { label: '', url: '', icon: 'fab fa-discord', style: 'discord' };
    sec.secondaryButton = sec.secondaryButton || { label: '', url: '', icon: 'fas fa-gamepad', style: 'soft' };
    sec.highlights = sec.highlights || [];

    container.appendChild(
      el('div', { className: 'field-group' }, [
        el('div', { className: 'field-card' }, [
          el('div', { className: 'field-card-title', text: 'Headline & Mission' }),
          textField({ label: 'Main Headline (H1)', value: sec.headline, onChange: (v) => (sec.headline = v) }),
          textareaField({ label: 'Subtitle', value: sec.subtitle, rows: 2, onChange: (v) => (sec.subtitle = v) }),
          textField({ label: 'Mission Box Label', value: sec.missionLabel, placeholder: 'Our Mission', onChange: (v) => (sec.missionLabel = v) }),
          textareaField({ label: 'Mission Statement', value: sec.mission, rows: 4, onChange: (v) => (sec.mission = v) }),
          toggleField({ label: 'Show Hero Image / Mascot', checked: sec.showImage !== false, onChange: (v) => (sec.showImage = v) }),
          imageField({ label: 'Hero Image', value: sec.image, onChange: (v) => (sec.image = v) }),
          textareaField({
            label: 'Bottom Highlights (one per line)',
            value: sec.highlights.join('\n'),
            rows: 3,
            onChange: (v) => (sec.highlights = v.split('\n').map((s) => s.trim()).filter(Boolean))
          })
        ]),
        el('div', { className: 'field-card' }, [
          el('div', { className: 'field-card-title', text: 'Primary & Secondary Buttons' }),
          el('div', { className: 'field-row' }, [
            textField({ label: 'Primary Button Text', value: sec.primaryButton.label, onChange: (v) => (sec.primaryButton.label = v) }),
            selectField({
              label: 'Style',
              value: sec.primaryButton.style || 'discord',
              options: [
                { value: 'discord', label: 'Discord Blurple' },
                { value: 'primary', label: 'Theme Accent' },
                { value: 'soft', label: 'Soft Neutral' }
              ],
              onChange: (v) => (sec.primaryButton.style = v)
            })
          ]),
          textField({ label: 'Primary Button URL', value: sec.primaryButton.url, onChange: (v) => (sec.primaryButton.url = v) }),
          el('div', { className: 'field-row' }, [
            textField({ label: 'Secondary Button Text', value: sec.secondaryButton.label, onChange: (v) => (sec.secondaryButton.label = v) }),
            textField({ label: 'Secondary Button URL', value: sec.secondaryButton.url, onChange: (v) => (sec.secondaryButton.url = v) })
          ])
        ])
      ])
    );
  }

  function renderAnnouncementsInspector(container, sec) {
    sec.items = sec.items || [];
    container.appendChild(
      el('div', { className: 'panel-head-row' }, [
        el('div', { className: 'panel-heading', text: `Posts & Events (${sec.items.length})` }),
        el(
          'button',
          {
            type: 'button',
            className: 'st-btn st-btn-soft st-btn-sm',
            onClick: () => mutateStructure(() => sec.items.unshift(Schemas.createAnnouncement()))
          },
          [el('i', { className: 'fas fa-plus' }), ' Add Post']
        )
      ])
    );

    const stack = el('div', { className: 'item-stack' });
    sec.items.forEach((item, i) => {
      stack.appendChild(
        collapsibleItemBox({
          key: item.id || `${sec.id}-ann-${i}`,
          title: item.title || 'Announcement',
          index: i,
          total: sec.items.length,
          onMoveUp: () => mutateStructure(() => moveInArray(sec.items, i, i - 1)),
          onMoveDown: () => mutateStructure(() => moveInArray(sec.items, i, i + 1)),
          onDelete: () => mutateStructure(() => sec.items.splice(i, 1)),
          bodyChildren: [
            toggleField({ label: 'Pin to top', checked: item.pinned, onChange: (v) => (item.pinned = v) }),
            el('div', { className: 'field-row' }, [
              selectField({
                label: 'Type',
                value: item.kind || 'announcement',
                options: [
                  { value: 'announcement', label: 'Announcement' },
                  { value: 'event', label: 'Event' },
                  { value: 'update', label: 'Update' }
                ],
                onChange: (v) => (item.kind = v)
              }),
              textField({ label: 'Tag', value: item.tag, placeholder: 'Minecraft / Event', onChange: (v) => (item.tag = v) })
            ]),
            el('div', { className: 'field-row' }, [
              textField({ label: 'Title', value: item.title, onChange: (v) => (item.title = v) }),
              textField({ label: 'Date / Time', value: item.date, placeholder: 'Dec 12 · 7 PM UTC', onChange: (v) => (item.date = v) })
            ]),
            textareaField({ label: 'Summary', value: item.summary, rows: 3, onChange: (v) => (item.summary = v) }),
            el('div', { className: 'field-row' }, [
              textField({ label: 'Link Label (optional)', value: item.linkLabel, onChange: (v) => (item.linkLabel = v) }),
              textField({ label: 'Link URL', value: item.linkUrl, onChange: (v) => (item.linkUrl = v) })
            ])
          ]
        })
      );
    });
    container.appendChild(stack);
  }

  function renderGamesInspector(container, sec) {
    sec.games = sec.games || [];
    container.appendChild(
      el('div', { className: 'panel-head-row' }, [
        el('div', { className: 'panel-heading', text: `Games & Servers (${sec.games.length})` }),
        el(
          'button',
          {
            type: 'button',
            className: 'st-btn st-btn-soft st-btn-sm',
            onClick: () => mutateStructure(() => sec.games.push(Schemas.createGame()))
          },
          [el('i', { className: 'fas fa-plus' }), ' Add Game']
        )
      ])
    );

    const stack = el('div', { className: 'item-stack' });
    sec.games.forEach((game, gi) => {
      game.addresses = game.addresses || [];
      game.modes = game.modes || [];
      game.links = game.links || [];

      // Nested server addresses editor
      const addrCards = game.addresses.map((addr, ai) =>
        el('div', { className: 'field-card' }, [
          el('div', { className: 'field-card-head' }, [
            el('span', { className: 'field-card-title', text: addr.label || `Address ${ai + 1}` }),
            el('button', {
              type: 'button',
              className: 'mini-icon-btn danger',
              onClick: () => mutateStructure(() => game.addresses.splice(ai, 1))
            }, [el('i', { className: 'fas fa-trash-alt' })])
          ]),
          el('div', { className: 'field-row' }, [
            textField({ label: 'Edition / Label', value: addr.label, placeholder: 'Java Edition', onChange: (v) => (addr.label = v) }),
            textField({ label: 'Server IP / Host', value: addr.address, placeholder: 'FemboyMC.net', onChange: (v) => (addr.address = v) })
          ]),
          el('div', { className: 'field-row' }, [
            textField({ label: 'Port (optional)', value: addr.port, placeholder: '19132', onChange: (v) => (addr.port = v) }),
            textField({ label: 'Version / Note', value: addr.version, placeholder: '1.21+ Crossplay', onChange: (v) => (addr.version = v) })
          ])
        ])
      );

      // Nested modes editor
      const modeCards = game.modes.map((mode, mi) =>
        el('div', { className: 'field-card' }, [
          el('div', { className: 'field-card-head' }, [
            el('span', { className: 'field-card-title', text: mode.name || `Mode ${mi + 1}` }),
            el('button', {
              type: 'button',
              className: 'mini-icon-btn danger',
              onClick: () => mutateStructure(() => game.modes.splice(mi, 1))
            }, [el('i', { className: 'fas fa-trash-alt' })])
          ]),
          el('div', { className: 'field-row' }, [
            textField({ label: 'Mode / Experience Name', value: mode.name, onChange: (v) => (mode.name = v) }),
            iconSelectField({ label: 'Icon', value: mode.icon, onChange: (v) => (mode.icon = v) })
          ]),
          textareaField({ label: 'Description', value: mode.description, rows: 2, onChange: (v) => (mode.description = v) })
        ])
      );

      // Nested links editor
      const linkCards = game.links.map((lnk, li) =>
        el('div', { className: 'field-card' }, [
          el('div', { className: 'field-card-head' }, [
            el('span', { className: 'field-card-title', text: lnk.label || `Link ${li + 1}` }),
            el('button', {
              type: 'button',
              className: 'mini-icon-btn danger',
              onClick: () => mutateStructure(() => game.links.splice(li, 1))
            }, [el('i', { className: 'fas fa-trash-alt' })])
          ]),
          el('div', { className: 'field-row' }, [
            textField({ label: 'Button / Link Text', value: lnk.label, onChange: (v) => (lnk.label = v) }),
            selectField({
              label: 'Style',
              value: lnk.style || 'soft',
              options: [
                { value: 'primary', label: 'Primary Button' },
                { value: 'soft', label: 'Soft Pill Button' },
                { value: 'link', label: 'Text Link' }
              ],
              onChange: (v) => (lnk.style = v)
            })
          ]),
          textField({ label: 'URL', value: lnk.url, onChange: (v) => (lnk.url = v) })
        ])
      );

      stack.appendChild(
        collapsibleItemBox({
          key: game.id || `${sec.id}-game-${gi}`,
          title: game.name || 'Game Server',
          index: gi,
          total: sec.games.length,
          onMoveUp: () => mutateStructure(() => moveInArray(sec.games, gi, gi - 1)),
          onMoveDown: () => mutateStructure(() => moveInArray(sec.games, gi, gi + 1)),
          onDelete: () => mutateStructure(() => sec.games.splice(gi, 1)),
          bodyChildren: [
            el('div', { className: 'field-row' }, [
              textField({ label: 'Game / Server Name', value: game.name, onChange: (v) => (game.name = v) }),
              selectField({
                label: 'Platform',
                value: game.platform || 'custom',
                options: [
                  { value: 'minecraft', label: 'Minecraft' },
                  { value: 'roblox', label: 'Roblox' },
                  { value: 'steam', label: 'Steam / PC' },
                  { value: 'vrchat', label: 'VRChat' },
                  { value: 'custom', label: 'Other Game' }
                ],
                onChange: (v) => (game.platform = v)
              })
            ]),
            el('div', { className: 'field-row' }, [
              selectField({
                label: 'Status',
                value: game.status || 'online',
                options: [
                  { value: 'online', label: 'Online' },
                  { value: 'open', label: 'Open' },
                  { value: 'coming-soon', label: 'Coming Soon' },
                  { value: 'maintenance', label: 'Maintenance' },
                  { value: 'closed', label: 'Offline / Closed' }
                ],
                onChange: (v) => (game.status = v)
              }),
              textField({ label: 'Status Badge Label', value: game.statusLabel, placeholder: 'Online', onChange: (v) => (game.statusLabel = v) })
            ]),
            textareaField({ label: 'Description', value: game.description, rows: 2, onChange: (v) => (game.description = v) }),
            imageField({ label: 'Banner Image (optional)', value: game.bannerImage, placeholder: 'assets/uploads/...', onChange: (v) => (game.bannerImage = v) }),

            el('div', { className: 'panel-head-row', style: { marginTop: '0.4rem', marginBottom: '0.2rem' } }, [
              el('strong', { style: { fontSize: '0.8rem' }, text: `Click-to-Copy IPs (${game.addresses.length})` }),
              el('button', {
                type: 'button',
                className: 'st-btn st-btn-sm',
                onClick: () => mutateStructure(() => game.addresses.push(Schemas.createAddress()))
              }, [el('i', { className: 'fas fa-plus' }), ' IP'])
            ]),
            ...addrCards,

            el('div', { className: 'panel-head-row', style: { marginTop: '0.4rem', marginBottom: '0.2rem' } }, [
              el('strong', { style: { fontSize: '0.8rem' }, text: `Gamemodes / Experiences (${game.modes.length})` }),
              el('button', {
                type: 'button',
                className: 'st-btn st-btn-sm',
                onClick: () => mutateStructure(() => game.modes.push(Schemas.createMode()))
              }, [el('i', { className: 'fas fa-plus' }), ' Mode'])
            ]),
            ...modeCards,

            el('div', { className: 'panel-head-row', style: { marginTop: '0.4rem', marginBottom: '0.2rem' } }, [
              el('strong', { style: { fontSize: '0.8rem' }, text: `Action Links (${game.links.length})` }),
              el('button', {
                type: 'button',
                className: 'st-btn st-btn-sm',
                onClick: () => mutateStructure(() => game.links.push(Schemas.createGameLink()))
              }, [el('i', { className: 'fas fa-plus' }), ' Link'])
            ]),
            ...linkCards
          ]
        })
      );
    });
    container.appendChild(stack);
  }

  function renderCommunityInspector(container, sec) {
    sec.items = sec.items || [];
    container.appendChild(
      el('div', { className: 'panel-head-row' }, [
        el('div', { className: 'panel-heading', text: `Offerings (${sec.items.length})` }),
        el(
          'button',
          {
            type: 'button',
            className: 'st-btn st-btn-soft st-btn-sm',
            onClick: () => mutateStructure(() => sec.items.push(Schemas.createCommunityItem()))
          },
          [el('i', { className: 'fas fa-plus' }), ' Add Item']
        )
      ])
    );

    const stack = el('div', { className: 'item-stack' });
    sec.items.forEach((item, i) => {
      stack.appendChild(
        collapsibleItemBox({
          key: item.id || `${sec.id}-comm-${i}`,
          title: item.name || 'Community Offering',
          index: i,
          total: sec.items.length,
          onMoveUp: () => mutateStructure(() => moveInArray(sec.items, i, i - 1)),
          onMoveDown: () => mutateStructure(() => moveInArray(sec.items, i, i + 1)),
          onDelete: () => mutateStructure(() => sec.items.splice(i, 1)),
          bodyChildren: [
            el('div', { className: 'field-row' }, [
              textField({ label: 'Name', value: item.name, onChange: (v) => (item.name = v) }),
              textField({ label: 'Badge', value: item.badge, placeholder: 'Main Hub / Bot', onChange: (v) => (item.badge = v) })
            ]),
            el('div', { className: 'field-row' }, [
              selectField({
                label: 'Category',
                value: item.category || 'discord',
                options: [
                  { value: 'discord', label: 'Discord Server' },
                  { value: 'bot', label: 'Bot' },
                  { value: 'tool', label: 'Tool / Support' },
                  { value: 'resource', label: 'Resource' }
                ],
                onChange: (v) => (item.category = v)
              }),
              iconSelectField({ label: 'Icon', value: item.icon, onChange: (v) => (item.icon = v) })
            ]),
            textareaField({ label: 'Description', value: item.description, rows: 2, onChange: (v) => (item.description = v) }),
            el('div', { className: 'field-row' }, [
              textField({ label: 'Button Label', value: item.ctaLabel, onChange: (v) => (item.ctaLabel = v) }),
              textField({ label: 'URL', value: item.url, onChange: (v) => (item.url = v) })
            ])
          ]
        })
      );
    });
    container.appendChild(stack);
  }

  function renderSupportShopInspector(container, sec) {
    sec.primaryButton = sec.primaryButton || { label: '', url: '', icon: 'fas fa-bag-shopping', style: 'primary' };
    sec.secondaryButton = sec.secondaryButton || { label: '', url: '', icon: 'fas fa-mug-hot', style: 'kofi' };
    sec.perks = sec.perks || [];
    sec.merch = sec.merch || [];

    const btnStyles = [
      { value: 'primary', label: 'Theme Accent' },
      { value: 'kofi', label: 'Ko-fi Coral' },
      { value: 'discord', label: 'Discord Blurple' },
      { value: 'soft', label: 'Soft Neutral' }
    ];

    container.appendChild(
      el('div', { className: 'field-group' }, [
        el('div', { className: 'field-card' }, [
          el('div', { className: 'field-card-title', text: 'Store & Support Banner' }),
          textareaField({ label: 'Story / Description', value: sec.description, rows: 3, onChange: (v) => (sec.description = v) }),
          el('div', { className: 'field-row' }, [
            textField({ label: 'Primary Button (e.g. PayNow Store)', value: sec.primaryButton.label, onChange: (v) => (sec.primaryButton.label = v) }),
            selectField({ label: 'Style', value: sec.primaryButton.style || 'primary', options: btnStyles, onChange: (v) => (sec.primaryButton.style = v) })
          ]),
          textField({ label: 'Primary Button URL (PayNow / Store)', value: sec.primaryButton.url, placeholder: 'https://...', onChange: (v) => (sec.primaryButton.url = v) }),
          el('div', { className: 'field-row' }, [
            textField({ label: 'Secondary Button (e.g. Ko-fi)', value: sec.secondaryButton.label, onChange: (v) => (sec.secondaryButton.label = v) }),
            selectField({ label: 'Style', value: sec.secondaryButton.style || 'kofi', options: btnStyles, onChange: (v) => (sec.secondaryButton.style = v) })
          ]),
          textField({ label: 'Secondary Button URL (Ko-fi / Donate)', value: sec.secondaryButton.url, placeholder: 'https://ko-fi.com/femboyhangout', onChange: (v) => (sec.secondaryButton.url = v) })
        ])
      ])
    );

    // Perks
    container.appendChild(
      el('div', { className: 'panel-head-row' }, [
        el('div', { className: 'panel-heading', text: `Supporter Perks (${sec.perks.length})` }),
        el(
          'button',
          {
            type: 'button',
            className: 'st-btn st-btn-soft st-btn-sm',
            onClick: () => mutateStructure(() => sec.perks.push(Schemas.createPerk()))
          },
          [el('i', { className: 'fas fa-plus' }), ' Add Perk']
        )
      ])
    );

    const perkStack = el('div', { className: 'item-stack', style: { marginBottom: '1.25rem' } });
    sec.perks.forEach((perk, i) => {
      perkStack.appendChild(
        collapsibleItemBox({
          key: perk.id || `${sec.id}-perk-${i}`,
          title: perk.name || 'Supporter Tier',
          index: i,
          total: sec.perks.length,
          onMoveUp: () => mutateStructure(() => moveInArray(sec.perks, i, i - 1)),
          onMoveDown: () => mutateStructure(() => moveInArray(sec.perks, i, i + 1)),
          onDelete: () => mutateStructure(() => sec.perks.splice(i, 1)),
          bodyChildren: [
            el('div', { className: 'field-row' }, [
              textField({ label: 'Tier Name', value: perk.name, onChange: (v) => (perk.name = v) }),
              textField({ label: 'Price / Tag', value: perk.price, placeholder: '$5 / mo', onChange: (v) => (perk.price = v) })
            ]),
            textField({ label: 'Badge', value: perk.badge, placeholder: 'Cosmetic', onChange: (v) => (perk.badge = v) }),
            textareaField({ label: 'Description', value: perk.description, rows: 2, onChange: (v) => (perk.description = v) }),
            textareaField({
              label: 'Bullet Points (one per line)',
              value: (perk.features || []).join('\n'),
              rows: 3,
              onChange: (v) => (perk.features = v.split('\n').map((s) => s.trim()).filter(Boolean))
            }),
            el('div', { className: 'field-row' }, [
              textField({ label: 'Button Label', value: perk.ctaLabel, onChange: (v) => (perk.ctaLabel = v) }),
              textField({ label: 'URL', value: perk.url, onChange: (v) => (perk.url = v) })
            ])
          ]
        })
      );
    });
    container.appendChild(perkStack);

    // Merch
    container.appendChild(
      el('div', { className: 'panel-head-row' }, [
        el('div', { className: 'panel-heading', text: `Merch & Store Items (${sec.merch.length})` }),
        el(
          'button',
          {
            type: 'button',
            className: 'st-btn st-btn-soft st-btn-sm',
            onClick: () => mutateStructure(() => sec.merch.push(Schemas.createMerch()))
          },
          [el('i', { className: 'fas fa-plus' }), ' Add Merch']
        )
      ])
    );

    const merchStack = el('div', { className: 'item-stack' });
    sec.merch.forEach((item, i) => {
      merchStack.appendChild(
        collapsibleItemBox({
          key: item.id || `${sec.id}-merch-${i}`,
          title: item.name || 'Merch Item',
          index: i,
          total: sec.merch.length,
          onMoveUp: () => mutateStructure(() => moveInArray(sec.merch, i, i - 1)),
          onMoveDown: () => mutateStructure(() => moveInArray(sec.merch, i, i + 1)),
          onDelete: () => mutateStructure(() => sec.merch.splice(i, 1)),
          bodyChildren: [
            el('div', { className: 'field-row' }, [
              textField({ label: 'Item Name', value: item.name, onChange: (v) => (item.name = v) }),
              textField({ label: 'Price', value: item.price, placeholder: '$25', onChange: (v) => (item.price = v) })
            ]),
            selectField({
              label: 'Availability',
              value: item.status || 'available',
              options: [
                { value: 'available', label: 'Available' },
                { value: 'coming-soon', label: 'Coming Soon' },
                { value: 'sold-out', label: 'Sold Out' }
              ],
              onChange: (v) => (item.status = v)
            }),
            imageField({ label: 'Product Photo', value: item.image, onChange: (v) => (item.image = v) }),
            textareaField({ label: 'Description', value: item.description, rows: 2, onChange: (v) => (item.description = v) }),
            el('div', { className: 'field-row' }, [
              textField({ label: 'Button Label', value: item.ctaLabel, onChange: (v) => (item.ctaLabel = v) }),
              textField({ label: 'Shop URL', value: item.url, onChange: (v) => (item.url = v) })
            ])
          ]
        })
      );
    });
    container.appendChild(merchStack);
  }

  function renderStaffInspector(container, sec) {
    sec.members = sec.members || [];
    container.appendChild(
      el('div', { className: 'panel-head-row' }, [
        el('div', { className: 'panel-heading', text: `Team Members (${sec.members.length})` }),
        el(
          'button',
          {
            type: 'button',
            className: 'st-btn st-btn-soft st-btn-sm',
            onClick: () => mutateStructure(() => sec.members.push(Schemas.createStaffMember()))
          },
          [el('i', { className: 'fas fa-plus' }), ' Add Member']
        )
      ])
    );

    const stack = el('div', { className: 'item-stack' });
    sec.members.forEach((m, i) => {
      stack.appendChild(
        collapsibleItemBox({
          key: m.id || `${sec.id}-staff-${i}`,
          title: `${m.name || 'Member'}${m.role ? ` — ${m.role}` : ''}`,
          index: i,
          total: sec.members.length,
          onMoveUp: () => mutateStructure(() => moveInArray(sec.members, i, i - 1)),
          onMoveDown: () => mutateStructure(() => moveInArray(sec.members, i, i + 1)),
          onDelete: () => mutateStructure(() => sec.members.splice(i, 1)),
          bodyChildren: [
            el('div', { className: 'field-row' }, [
              textField({ label: 'Display Name', value: m.name, onChange: (v) => (m.name = v) }),
              textField({ label: 'Pronouns (optional)', value: m.pronouns, placeholder: 'he/they', onChange: (v) => (m.pronouns = v) })
            ]),
            el('div', { className: 'field-row' }, [
              textField({ label: 'Role Title', value: m.role, placeholder: 'Head Moderator', onChange: (v) => (m.role = v) }),
              textField({ label: 'Filter Group', value: m.group, placeholder: 'Leadership / Moderation', onChange: (v) => (m.group = v) })
            ]),
            imageField({ label: 'Avatar Image (blank = pastel initials)', value: m.avatar, onChange: (v) => (m.avatar = v) }),
            textareaField({ label: 'Short Bio', value: m.bio, rows: 2, onChange: (v) => (m.bio = v) }),
            el('div', { className: 'field-row' }, [
              textField({ label: 'Link Label (optional)', value: m.linkLabel, onChange: (v) => (m.linkLabel = v) }),
              textField({ label: 'Link URL', value: m.linkUrl, onChange: (v) => (m.linkUrl = v) })
            ])
          ]
        })
      );
    });
    container.appendChild(stack);
  }

  function renderRulesLegalInspector(container, sec) {
    sec.cards = sec.cards || [];
    container.appendChild(
      el('div', { className: 'panel-head-row' }, [
        el('div', { className: 'panel-heading', text: `Policy & Rule Cards (${sec.cards.length})` }),
        el(
          'button',
          {
            type: 'button',
            className: 'st-btn st-btn-soft st-btn-sm',
            onClick: () => mutateStructure(() => sec.cards.push(Schemas.createRuleCard()))
          },
          [el('i', { className: 'fas fa-plus' }), ' Add Card']
        )
      ])
    );

    const stack = el('div', { className: 'item-stack' });
    sec.cards.forEach((card, i) => {
      stack.appendChild(
        collapsibleItemBox({
          key: card.id || `${sec.id}-rule-${i}`,
          title: card.title || 'Rule Card',
          index: i,
          total: sec.cards.length,
          onMoveUp: () => mutateStructure(() => moveInArray(sec.cards, i, i - 1)),
          onMoveDown: () => mutateStructure(() => moveInArray(sec.cards, i, i + 1)),
          onDelete: () => mutateStructure(() => sec.cards.splice(i, 1)),
          bodyChildren: [
            el('div', { className: 'field-row' }, [
              textField({ label: 'Title', value: card.title, onChange: (v) => (card.title = v) }),
              iconSelectField({ label: 'Icon', value: card.icon, onChange: (v) => (card.icon = v) })
            ]),
            selectField({
              label: 'Status',
              value: card.status || 'live',
              options: [
                { value: 'live', label: 'Live' },
                { value: 'coming-soon', label: 'Coming Soon (Disabled)' }
              ],
              onChange: (v) => (card.status = v)
            }),
            textareaField({ label: 'Description', value: card.description, rows: 2, onChange: (v) => (card.description = v) }),
            el('div', { className: 'field-row' }, [
              textField({ label: 'Button Label', value: card.buttonLabel, onChange: (v) => (card.buttonLabel = v) }),
              textField({ label: 'Link URL', value: card.url, placeholder: 'rules.html or https://...', onChange: (v) => (card.url = v) })
            ])
          ]
        })
      );
    });
    container.appendChild(stack);
  }

  function renderApplicationsInspector(container, sec) {
    sec.forms = sec.forms || [];
    container.appendChild(
      el('div', { className: 'panel-head-row' }, [
        el('div', { className: 'panel-heading', text: `Forms (${sec.forms.length})` }),
        el(
          'button',
          {
            type: 'button',
            className: 'st-btn st-btn-soft st-btn-sm',
            onClick: () => mutateStructure(() => sec.forms.push(Schemas.createAppForm()))
          },
          [el('i', { className: 'fas fa-plus' }), ' Add Form']
        )
      ])
    );

    const stack = el('div', { className: 'item-stack' });
    sec.forms.forEach((form, i) => {
      stack.appendChild(
        collapsibleItemBox({
          key: form.id || `${sec.id}-app-${i}`,
          title: form.title || 'Application',
          index: i,
          total: sec.forms.length,
          onMoveUp: () => mutateStructure(() => moveInArray(sec.forms, i, i - 1)),
          onMoveDown: () => mutateStructure(() => moveInArray(sec.forms, i, i + 1)),
          onDelete: () => mutateStructure(() => sec.forms.splice(i, 1)),
          bodyChildren: [
            el('div', { className: 'field-row' }, [
              textField({ label: 'Title', value: form.title, onChange: (v) => (form.title = v) }),
              selectField({
                label: 'Status',
                value: form.status || 'open',
                options: [
                  { value: 'open', label: 'Open' },
                  { value: 'closed', label: 'Closed' }
                ],
                onChange: (v) => (form.status = v)
              })
            ]),
            el('div', { className: 'field-row' }, [
              iconSelectField({ label: 'Icon', value: form.icon, onChange: (v) => (form.icon = v) }),
              textField({ label: 'Short Note', value: form.note, placeholder: 'Reviewed by staff', onChange: (v) => (form.note = v) })
            ]),
            textareaField({ label: 'Description', value: form.description, rows: 2, onChange: (v) => (form.description = v) }),
            el('div', { className: 'field-row' }, [
              textField({ label: 'Button Label', value: form.buttonLabel, onChange: (v) => (form.buttonLabel = v) }),
              textField({ label: 'Form URL', value: form.url, onChange: (v) => (form.url = v) })
            ])
          ]
        })
      );
    });
    container.appendChild(stack);
  }

  function renderSocialsInspector(container, sec) {
    sec.links = sec.links || [];
    container.appendChild(
      el('div', { className: 'panel-head-row' }, [
        el('div', { className: 'panel-heading', text: `Social Platforms (${sec.links.length})` }),
        el(
          'button',
          {
            type: 'button',
            className: 'st-btn st-btn-soft st-btn-sm',
            onClick: () => mutateStructure(() => sec.links.push(Schemas.createSocialLink()))
          },
          [el('i', { className: 'fas fa-plus' }), ' Add Social']
        )
      ])
    );

    const stack = el('div', { className: 'item-stack' });
    sec.links.forEach((lnk, i) => {
      stack.appendChild(
        collapsibleItemBox({
          key: lnk.id || `${sec.id}-soc-${i}`,
          title: `${lnk.label || lnk.platform}${lnk.handle ? ` (${lnk.handle})` : ''}`,
          index: i,
          total: sec.links.length,
          onMoveUp: () => mutateStructure(() => moveInArray(sec.links, i, i - 1)),
          onMoveDown: () => mutateStructure(() => moveInArray(sec.links, i, i + 1)),
          onDelete: () => mutateStructure(() => sec.links.splice(i, 1)),
          bodyChildren: [
            el('div', { className: 'field-row' }, [
              selectField({
                label: 'Platform',
                value: lnk.platform || 'custom',
                options: Schemas.SOCIAL_PLATFORMS,
                onChange: (v) => {
                  lnk.platform = v;
                  const match = Schemas.SOCIAL_PLATFORMS.find((p) => p.value === v);
                  if (match && v !== 'custom') lnk.label = match.label;
                }
              }),
              textField({ label: 'Display Label', value: lnk.label, onChange: (v) => (lnk.label = v) })
            ]),
            el('div', { className: 'field-row' }, [
              textField({ label: 'Handle / Subtitle', value: lnk.handle, placeholder: '@femboyhangout', onChange: (v) => (lnk.handle = v) }),
              textField({ label: 'Profile URL', value: lnk.url, onChange: (v) => (lnk.url = v) })
            ])
          ]
        })
      );
    });
    container.appendChild(stack);
  }

  function renderCustomInspector(container, sec) {
    sec.buttons = sec.buttons || [];
    container.appendChild(
      el('div', { className: 'field-group' }, [
        el('div', { className: 'field-card' }, [
          selectField({
            label: 'Card Width',
            value: sec.layout || 'centered',
            options: [
              { value: 'centered', label: 'Centered Reading Width' },
              { value: 'wide', label: 'Full Container Width' }
            ],
            onChange: (v) => (sec.layout = v)
          }),
          textareaField({
            label: 'Content (Markdown)',
            value: sec.markdown,
            rows: 7,
            mono: true,
            markdownToolbar: true,
            onChange: (v) => (sec.markdown = v)
          })
        ])
      ])
    );

    container.appendChild(
      el('div', { className: 'panel-head-row' }, [
        el('div', { className: 'panel-heading', text: `Buttons (${sec.buttons.length})` }),
        el(
          'button',
          {
            type: 'button',
            className: 'st-btn st-btn-soft st-btn-sm',
            onClick: () => mutateStructure(() => sec.buttons.push(Schemas.createCustomButton()))
          },
          [el('i', { className: 'fas fa-plus' }), ' Add Button']
        )
      ])
    );

    const stack = el('div', { className: 'item-stack' });
    sec.buttons.forEach((b, i) => {
      stack.appendChild(
        el('div', { className: 'field-card' }, [
          el('div', { className: 'field-card-head' }, [
            el('span', { className: 'field-card-title', text: b.label || `Button ${i + 1}` }),
            el('button', {
              type: 'button',
              className: 'mini-icon-btn danger',
              onClick: () => mutateStructure(() => sec.buttons.splice(i, 1))
            }, [el('i', { className: 'fas fa-trash-alt' })])
          ]),
          el('div', { className: 'field-row' }, [
            textField({ label: 'Label', value: b.label, onChange: (v) => (b.label = v) }),
            selectField({
              label: 'Style',
              value: b.style || 'primary',
              options: [
                { value: 'primary', label: 'Theme Accent' },
                { value: 'discord', label: 'Discord Blurple' },
                { value: 'soft', label: 'Soft Neutral' }
              ],
              onChange: (v) => (b.style = v)
            })
          ]),
          textField({ label: 'URL', value: b.url, onChange: (v) => (b.url = v) })
        ])
      );
    });
    container.appendChild(stack);
  }

  /* ========================================================================
     Theme & Brand Tab
     ======================================================================== */

  function renderThemeBrandTab(container) {
    const site = state.site;
    site.theme = site.theme || {};
    site.brand = site.brand || {};
    site.meta = site.meta || {};
    site.footer = site.footer || { links: [] };

    // Preset picker
    const presetGrid = el(
      'div',
      { className: 'preset-grid' },
      Schemas.THEME_PRESETS.map((p) =>
        el(
          'button',
          {
            type: 'button',
            className: `preset-card${(site.theme.preset || 'blossom') === p.id ? ' active' : ''}`,
            onClick: () => mutateStructure(() => (site.theme.preset = p.id))
          },
          [
            el(
              'div',
              { className: 'preset-swatches' },
              p.swatches.map((hex) => el('span', { className: 'preset-dot', style: { background: hex } }))
            ),
            el('div', { className: 'preset-name', text: p.name }),
            el('div', { className: 'preset-desc', text: p.desc })
          ]
        )
      )
    );

    const makeColorOverride = (label, key, defaultHex) => {
      const picker = el('input', {
        type: 'color',
        value: /^#[0-9a-fA-F]{6}$/.test(site.theme[key] || '') ? site.theme[key] : defaultHex,
        style: { width: '40px', height: '34px', border: '1px solid var(--st-border-strong)', borderRadius: '8px', cursor: 'pointer', padding: '2px', background: 'var(--st-surface)' }
      });
      const hexInput = el('input', {
        type: 'text',
        className: 'st-input',
        value: site.theme[key] || '',
        placeholder: 'Preset default'
      });
      picker.addEventListener('input', (e) => {
        hexInput.value = e.target.value;
        mutateText(() => (site.theme[key] = e.target.value));
      });
      hexInput.addEventListener('input', (e) => mutateText(() => (site.theme[key] = e.target.value.trim())));
      const clearBtn = el('button', {
        type: 'button',
        className: 'st-btn st-btn-sm',
        text: 'Reset',
        onClick: () => {
          hexInput.value = '';
          mutateStructure(() => (site.theme[key] = ''), false);
        }
      });
      return el('div', { className: 'field' }, [
        el('label', { text: label }),
        el('div', { className: 'input-with-btn' }, [picker, hexInput, clearBtn])
      ]);
    };

    container.appendChild(
      el('div', { className: 'field-group' }, [
        el('div', { className: 'field-card' }, [
          el('div', { className: 'field-card-title', text: 'Pastel Color Palette' }),
          presetGrid,
          makeColorOverride('Custom Primary Accent (optional)', 'customPrimary', '#df4d86'),
          makeColorOverride('Custom Secondary Accent (optional)', 'customSecondary', '#4a96f5'),
          selectField({
            label: 'Default Visitor Color Mode',
            value: site.theme.defaultMode || 'light',
            options: [
              { value: 'light', label: 'Light Pastel (Default)' },
              { value: 'dark', label: 'Cozy Dark Slate' },
              { value: 'system', label: 'Match Visitor Device' }
            ],
            onChange: (v) => (site.theme.defaultMode = v)
          }),
          toggleField({
            label: 'Allow visitors to toggle Light/Dark mode',
            checked: site.theme.allowModeToggle !== false,
            onChange: (v) => (site.theme.allowModeToggle = v)
          }),
          toggleField({
            label: 'Subtle floating pastel sparkles',
            checked: Boolean(site.theme.floatingCharms),
            onChange: (v) => (site.theme.floatingCharms = v)
          })
        ]),

        el('div', { className: 'field-card' }, [
          el('div', { className: 'field-card-title', text: 'Brand & Header' }),
          textField({ label: 'Site / Community Name', value: site.brand.name, onChange: (v) => (site.brand.name = v) }),
          imageField({ label: 'Logo Icon', value: site.brand.logo, onChange: (v) => (site.brand.logo = v) }),
          el('div', { className: 'field-row' }, [
            textField({ label: 'Header Discord CTA', value: site.brand.discordLabel, onChange: (v) => (site.brand.discordLabel = v) }),
            textField({ label: 'Discord Invite URL', value: site.brand.discordUrl, onChange: (v) => (site.brand.discordUrl = v) })
          ])
        ]),

        el('div', { className: 'field-card' }, [
          el('div', { className: 'field-card-title', text: 'Footer & SEO' }),
          textField({ label: 'Footer Message', value: site.footer.message, onChange: (v) => (site.footer.message = v) }),
          textField({ label: 'Footer Subtext', value: site.footer.subtext, onChange: (v) => (site.footer.subtext = v) }),
          el('div', { className: 'field-row' }, [
            textField({
              label: 'Support Contact Name',
              value: site.footer.supportName,
              placeholder: 'Guusje',
              onChange: (v) => (site.footer.supportName = v.trim())
            }),
            textField({
              label: 'Support Email',
              value: site.footer.supportEmail,
              placeholder: 'guusje@femboyhangout.org',
              onChange: (v) => (site.footer.supportEmail = v.trim())
            })
          ]),
          toggleField({
            label: 'Show subtle "Staff Editor" link in footer',
            checked: site.footer.showAdminLink !== false,
            onChange: (v) => (site.footer.showAdminLink = v)
          }),
          textField({ label: 'Browser Tab Title (SEO)', value: site.meta.title, onChange: (v) => (site.meta.title = v) }),
          textareaField({ label: 'Meta Description (SEO)', value: site.meta.description, rows: 2, onChange: (v) => (site.meta.description = v) })
        ])
      ])
    );
  }

  /* ========================================================================
     Media Manager Tab
     ======================================================================== */

  function renderMediaTab(container) {
    container.appendChild(el('div', { className: 'panel-heading', text: 'Media & Uploads', style: { marginBottom: '0.35rem' } }));
    container.appendChild(
      el('p', {
        className: 'panel-help',
        text: 'Upload images for staff avatars, game banners, or merch cards. Uploaded images preview immediately and commit into assets/uploads/ when you click Publish.'
      })
    );

    const dz = el('div', { className: 'upload-dropzone' }, [
      el('i', { className: 'fas fa-cloud-arrow-up', style: { fontSize: '1.6rem', color: 'var(--st-accent)', marginBottom: '0.45rem' } }),
      el('div', { style: { fontWeight: 700, fontSize: '0.88rem' }, text: 'Click or drag an image here' }),
      el('div', { style: { fontSize: '0.76rem', color: 'var(--st-ink-muted)', marginTop: '0.2rem' }, text: 'PNG, JPG, WebP, GIF or AVIF (up to 4 MB)' })
    ]);

    dz.addEventListener('click', () => {
      state.pendingImageAssign = null;
      document.getElementById('hidden-image-input').click();
    });
    dz.addEventListener('dragover', (e) => {
      e.preventDefault();
      dz.classList.add('dragover');
    });
    dz.addEventListener('dragleave', () => dz.classList.remove('dragover'));
    dz.addEventListener('drop', (e) => {
      e.preventDefault();
      dz.classList.remove('dragover');
      if (e.dataTransfer.files && e.dataTransfer.files[0]) {
        handleImageFile(e.dataTransfer.files[0]);
      }
    });

    container.appendChild(dz);

    const grid = el('div', { className: 'media-grid' });

    // Built-in icon.png
    const items = [
      { path: 'icon.png', src: '../icon.png', staged: false },
      ...Object.values(state.stagedMedia).map((m) => ({ path: m.path, src: m.dataUrl, staged: true }))
    ];

    items.forEach((item) => {
      grid.appendChild(
        el('div', { className: 'media-card' }, [
          el('div', { className: 'media-thumb' }, [el('img', { src: item.src, alt: item.path, loading: 'lazy', decoding: 'async' })]),
          el('div', { className: 'media-meta' }, [
            el('div', { className: 'media-name', text: item.path, title: item.path }),
            el('div', { style: { display: 'flex', gap: '0.3rem' } }, [
              el('button', {
                type: 'button',
                className: 'st-btn st-btn-sm',
                style: { flex: 1 },
                text: 'Copy Path',
                onClick: async () => {
                  try {
                    await navigator.clipboard.writeText(item.path);
                    showToast(`Copied ${item.path}`);
                  } catch {
                    showToast(item.path);
                  }
                }
              }),
              item.staged
                ? el('button', {
                    type: 'button',
                    className: 'st-btn st-btn-danger st-btn-sm',
                    title: 'Remove staged upload',
                    'aria-label': `Remove ${item.path}`,
                    onClick: () => {
                      delete state.stagedMedia[item.path];
                      updateDirtyBadge();
                      renderSidebar();
                      syncPreview();
                    }
                  }, [el('i', { className: 'fas fa-trash-alt' })])
                : null
            ])
          ])
        ])
      );
    });

    container.appendChild(grid);
  }

  const ALLOWED_IMAGE_TYPES = new Set(['image/png', 'image/jpeg', 'image/webp', 'image/gif', 'image/avif']);

  function handleImageFile(file) {
    if (!file) return;
    if (!ALLOWED_IMAGE_TYPES.has(file.type)) {
      showToast('Please select a PNG, JPG, WebP, GIF, or AVIF image');
      return;
    }
    if (file.size > 4 * 1024 * 1024) {
      showToast('Image must be smaller than 4 MB');
      return;
    }

    const reader = new FileReader();
    reader.onload = () => {
      const dataUrl = String(reader.result || '');
      const base64 = dataUrl.includes(',') ? dataUrl.split(',')[1] : '';
      const cleanName = file.name.toLowerCase().replace(/[^a-z0-9._-]/g, '-').replace(/-+/g, '-');
      const stamp = Date.now().toString(36).slice(-4);
      const repoPath = `assets/uploads/${stamp}-${cleanName}`;

      state.stagedMedia[repoPath] = {
        path: repoPath,
        base64,
        dataUrl,
        name: file.name,
        size: file.size
      };

      if (typeof state.pendingImageAssign === 'function') {
        const cb = state.pendingImageAssign;
        state.pendingImageAssign = null;
        cb(repoPath);
      }

      updateDirtyBadge();
      if (state.activeSideTab === 'media') renderSidebar();
      syncPreview();
      showToast(`Staged ${repoPath} for publish`);
    };
    reader.readAsDataURL(file);
  }

  /* ========================================================================
     Legal & Rules Document Editor (Rules, Terms of Service, Privacy Policy)
     ======================================================================== */

  function renderLegalEditor(container, docSlug) {
    state.legal.documents = state.legal.documents || {};
    const doc = state.legal.documents[docSlug];
    if (!doc) {
      container.appendChild(el('p', { className: 'panel-help', text: `Document "${docSlug}" not found in data/legal.json.` }));
      return;
    }
    doc.sections = doc.sections || [];

    const todayStr = new Date().toLocaleDateString('en-US', { month: 'long', day: 'numeric', year: 'numeric' });
    const updatedField = textField({ label: 'Last Updated Date', value: doc.lastUpdated, onChange: (v) => (doc.lastUpdated = v) });
    const setTodayBtn = el('button', {
      type: 'button',
      className: 'st-btn st-btn-soft st-btn-sm',
      text: 'Set Today',
      style: { alignSelf: 'end', height: '35px' },
      onClick: () => {
        mutateStructure(() => (doc.lastUpdated = todayStr));
        showToast(`Updated date to ${todayStr}`);
      }
    });

    container.appendChild(
      el('div', { className: 'field-group' }, [
        el('div', { className: 'field-card' }, [
          el('div', { className: 'field-card-title', text: `${doc.title || docSlug} Settings` }),
          el('div', { className: 'field-row' }, [
            textField({ label: 'Page Title', value: doc.title, onChange: (v) => (doc.title = v) }),
            textField({ label: 'Brand Header', value: doc.brand, onChange: (v) => (doc.brand = v) })
          ]),
          el('div', { style: { display: 'grid', gridTemplateColumns: '1fr auto', gap: '0.5rem' } }, [updatedField, setTodayBtn]),
          textareaField({ label: 'Short Summary Box (TL;DR)', value: doc.summary, rows: 3, onChange: (v) => (doc.summary = v) }),
          textField({ label: 'Bottom Button Label', value: doc.ctaLabel, onChange: (v) => (doc.ctaLabel = v) }),
          textField({ label: 'Bottom Button URL', value: doc.ctaUrl, onChange: (v) => (doc.ctaUrl = v) })
        ])
      ])
    );

    container.appendChild(
      el('div', { className: 'panel-head-row' }, [
        el('div', { className: 'panel-heading', text: `Document Sections (${doc.sections.length})` }),
        el(
          'button',
          {
            type: 'button',
            className: 'st-btn st-btn-soft st-btn-sm',
            onClick: () => mutateStructure(() => doc.sections.push(Schemas.createLegalSection(doc.sections.length + 1)))
          },
          [el('i', { className: 'fas fa-plus' }), ' Add Section']
        )
      ])
    );

    const stack = el('div', { className: 'item-stack' });
    doc.sections.forEach((sec, i) => {
      stack.appendChild(
        collapsibleItemBox({
          key: `legal-${docSlug}-${sec.id || i}`,
          title: sec.heading || `Section ${i + 1}`,
          index: i,
          total: doc.sections.length,
          onMoveUp: () => mutateStructure(() => moveInArray(doc.sections, i, i - 1)),
          onMoveDown: () => mutateStructure(() => moveInArray(doc.sections, i, i + 1)),
          onDelete: () => mutateStructure(() => doc.sections.splice(i, 1)),
          bodyChildren: [
            el('div', { className: 'field-row' }, [
              textField({ label: 'Section Heading', value: sec.heading, onChange: (v) => (sec.heading = v) }),
              textField({
                label: 'Anchor ID',
                value: sec.id,
                onChange: (v) => (sec.id = v.replace(/[^a-zA-Z0-9_-]/g, ''))
              })
            ]),
            textareaField({
              label: 'Section Content (Markdown)',
              value: sec.body,
              rows: 6,
              mono: true,
              markdownToolbar: true,
              onChange: (v) => (sec.body = v)
            })
          ]
        })
      );
    });

    container.appendChild(stack);
  }

  /* ========================================================================
     Modals: Add Section, GitHub Connect, Publish
     ======================================================================== */

  function openModal(id) {
    const m = document.getElementById(id);
    if (!m) return;
    if (typeof m.showModal === 'function') {
      if (!m.open) m.showModal();
    } else {
      m.setAttribute('open', '');
    }
  }

  function closeAllModals() {
    document.querySelectorAll('dialog.studio-dialog[open]').forEach((d) => {
      if (typeof d.close === 'function') d.close();
      else d.removeAttribute('open');
    });
  }

  function openAddSectionModal() {
    const grid = document.getElementById('section-picker-grid');
    if (!grid) return;
    grid.replaceChildren();

    Schemas.SECTION_CATALOG.forEach((item) => {
      const card = el(
        'button',
        {
          type: 'button',
          className: 'section-pick-card',
          onClick: () => {
            const newSec = item.create();
            mutateStructure(() => {
              state.site.sections.push(newSec);
              state.selectedSectionId = newSec.id;
            });
            closeAllModals();
            setTimeout(() => scrollPreviewToSection(newSec.id), 120);
            showToast(`Added "${item.label}" section`);
          }
        },
        [
          el('span', { className: 'sec-type-icon' }, [el('i', { className: item.icon })]),
          el('div', {}, [
            el('h3', { text: item.label }),
            el('p', { text: item.desc })
          ])
        ]
      );
      grid.appendChild(card);
    });

    openModal('modal-add-section');
  }

  function loadSavedGithubConfig() {
    try {
      const raw = localStorage.getItem(GH_CONFIG_KEY);
      if (raw) {
        const cfg = JSON.parse(raw);
        if (cfg.repoString) state.gh.repoString = cfg.repoString;
        if (cfg.branch) state.gh.branch = cfg.branch;
        if (typeof cfg.remember === 'boolean') state.gh.remember = cfg.remember;
        if (cfg.user) state.gh.user = cfg.user;
      }
      state.gh.token = localStorage.getItem(GH_TOKEN_LOCAL_KEY) || sessionStorage.getItem(GH_TOKEN_SESSION_KEY) || '';
    } catch (_) {
      // ignore
    }
    updateGithubButton();
  }

  function saveGithubConfig() {
    try {
      localStorage.setItem(
        GH_CONFIG_KEY,
        JSON.stringify({
          repoString: state.gh.repoString,
          branch: state.gh.branch,
          remember: state.gh.remember,
          user: state.gh.user
        })
      );
      localStorage.removeItem(GH_TOKEN_LOCAL_KEY);
      sessionStorage.removeItem(GH_TOKEN_SESSION_KEY);
      if (state.gh.token) {
        if (state.gh.remember) localStorage.setItem(GH_TOKEN_LOCAL_KEY, state.gh.token);
        else sessionStorage.setItem(GH_TOKEN_SESSION_KEY, state.gh.token);
      }
    } catch (_) {
      // ignore
    }
    updateGithubButton();
  }

  function updateGithubButton() {
    const btn = document.getElementById('connect-gh-btn');
    if (!btn) return;
    if (state.gh.token && state.gh.user) {
      btn.innerHTML = `<img src="${escapeHtml(state.gh.user.avatar_url)}" alt="" class="gh-avatar"><span>@${escapeHtml(state.gh.user.login)}</span>`;
      btn.title = `Connected to ${state.gh.repoString} (${state.gh.branch})`;
    } else if (state.gh.token) {
      btn.innerHTML = '<i class="fab fa-github" aria-hidden="true"></i><span>GitHub Ready</span>';
    } else {
      btn.innerHTML = '<i class="fab fa-github" aria-hidden="true"></i><span>Connect GitHub</span>';
    }
  }

  function openGithubModal() {
    document.getElementById('gh-repo-input').value = state.gh.repoString;
    document.getElementById('gh-branch-input').value = state.gh.branch;
    document.getElementById('gh-token-input').value = state.gh.token;
    document.getElementById('gh-remember-toggle').checked = state.gh.remember;
    document.getElementById('gh-modal-alert').replaceChildren();
    document.getElementById('gh-disconnect-btn').style.display = state.gh.token ? 'inline-flex' : 'none';
    openModal('modal-github');
  }

  async function handleVerifyGithub() {
    const repoString = document.getElementById('gh-repo-input').value.trim();
    const branch = document.getElementById('gh-branch-input').value.trim() || 'main';
    const token = document.getElementById('gh-token-input').value.trim();
    const remember = document.getElementById('gh-remember-toggle').checked;
    const alertBox = document.getElementById('gh-modal-alert');
    const saveBtn = document.getElementById('gh-verify-save-btn');

    saveBtn.disabled = true;
    saveBtn.innerHTML = '<i class="fas fa-spinner fa-spin" aria-hidden="true"></i> Verifying...';
    alertBox.replaceChildren();

    try {
      const info = await GitHub.verifyConnection({ repoString, branch, token });
      state.gh = { repoString: `${info.owner}/${info.repo}`, branch: info.branch, token, remember, user: info.user };
      saveGithubConfig();
      alertBox.innerHTML = `<div class="alert-banner success"><i class="fas fa-check-circle"></i><span>Connected as <strong>@${escapeHtml(info.user.login)}</strong> to <code>${escapeHtml(state.gh.repoString)}</code> (branch <code>${escapeHtml(info.branch)}</code>).</span></div>`;
      showToast(`Connected GitHub (@${info.user.login})`);
      setTimeout(closeAllModals, 850);
    } catch (err) {
      alertBox.innerHTML = `<div class="alert-banner error"><i class="fas fa-circle-exclamation"></i><span>${escapeHtml(err.message)}</span></div>`;
    } finally {
      saveBtn.disabled = false;
      saveBtn.innerHTML = '<i class="fas fa-plug" aria-hidden="true"></i> Connect &amp; Verify';
    }
  }

  function openPublishModal() {
    if (!state.gh.token) {
      openGithubModal();
      document.getElementById('gh-modal-alert').innerHTML =
        '<div class="alert-banner warning"><i class="fas fa-info-circle"></i><span>Connect your GitHub repository token once to publish changes directly from Studio.</span></div>';
      return;
    }

    const files = getChangedFiles();
    const listEl = document.getElementById('publish-files-list');
    const alertBox = document.getElementById('publish-modal-alert');
    const confirmBtn = document.getElementById('confirm-publish-btn');

    alertBox.replaceChildren();
    listEl.replaceChildren();

    if (files.length === 0) {
      listEl.innerHTML = '<li><span>No unsaved changes detected.</span><span style="color:var(--st-ink-muted)">Up to date</span></li>';
      confirmBtn.disabled = true;
    } else {
      confirmBtn.disabled = false;
      files.forEach((f) => {
        const li = el('li', {}, [
          el('span', { text: f.path }),
          el('span', { style: { fontFamily: 'var(--st-font-sans)', color: 'var(--st-ink-muted)', fontSize: '0.75rem' }, text: f.label })
        ]);
        listEl.appendChild(li);
      });
    }

    const hint = document.getElementById('publish-mode-hint');
    if (hint) {
      hint.innerHTML =
        state.publishMode === 'direct'
          ? `Commits straight to <code>${escapeHtml(state.gh.branch)}</code> — Cloudflare automatically deploys within seconds.`
          : `Creates a new branch and opens a Pull Request against <code>${escapeHtml(state.gh.branch)}</code> for review.`;
    }

    openModal('modal-publish');
  }

  async function handleConfirmPublish() {
    const files = getChangedFiles();
    if (!files.length) return;

    const commitMsg = document.getElementById('publish-commit-msg').value.trim() || 'Update website content via Studio';
    const alertBox = document.getElementById('publish-modal-alert');
    const confirmBtn = document.getElementById('confirm-publish-btn');

    confirmBtn.disabled = true;
    confirmBtn.innerHTML = '<i class="fas fa-spinner fa-spin" aria-hidden="true"></i> Publishing...';
    alertBox.replaceChildren();

    try {
      const result = await GitHub.publishAtomicCommit({
        repoString: state.gh.repoString,
        branch: state.gh.branch,
        token: state.gh.token,
        message: commitMsg,
        files,
        createPR: state.publishMode === 'pr',
        prTitle: commitMsg
      });

      if (result.mode === 'direct') {
        state.baselineSite = JSON.stringify(state.site, null, 2);
        state.baselineLegal = JSON.stringify(state.legal, null, 2);
        Object.values(state.stagedMedia).forEach((m) => {
          state.publishedMediaPreviews[m.path] = m.dataUrl;
        });
        state.stagedMedia = {};
        saveDraft();
        updateDirtyBadge();
        alertBox.innerHTML = `<div class="alert-banner success"><i class="fas fa-check-circle"></i><span>Published! Cloudflare will deploy automatically. <a href="${escapeHtml(result.url)}" target="_blank" rel="noopener noreferrer" style="color:inherit;text-decoration:underline;font-weight:800">View commit on GitHub ↗</a></span></div>`;
        showToast('Published to GitHub!');
      } else {
        alertBox.innerHTML = `<div class="alert-banner success"><i class="fas fa-code-pull-request"></i><span>Pull Request #${result.prNumber} opened! <a href="${escapeHtml(result.url)}" target="_blank" rel="noopener noreferrer" style="color:inherit;text-decoration:underline;font-weight:800">Review PR on GitHub ↗</a></span></div>`;
        showToast(`Opened PR #${result.prNumber}`);
      }
    } catch (err) {
      alertBox.innerHTML = `<div class="alert-banner error"><i class="fas fa-circle-exclamation"></i><span>${escapeHtml(err.message)}</span></div>`;
    } finally {
      confirmBtn.innerHTML = '<i class="fas fa-cloud-arrow-up" aria-hidden="true"></i> Publish Now';
      confirmBtn.disabled = getChangedFiles().length === 0;
    }
  }

  async function pullLatestFromGithub() {
    if (!state.gh.token) {
      openGithubModal();
      return;
    }
    if (getChangedFiles().length > 0 && !confirm('Pulling latest from GitHub will overwrite your unsaved local edits. Continue?')) {
      return;
    }
    try {
      showToast('Fetching latest from GitHub...');
      const [site, legal] = await Promise.all([
        GitHub.fetchJsonFile({ repoString: state.gh.repoString, branch: state.gh.branch, path: 'data/site.json', token: state.gh.token }),
        GitHub.fetchJsonFile({ repoString: state.gh.repoString, branch: state.gh.branch, path: 'data/legal.json', token: state.gh.token })
      ]);
      state.site = site;
      state.legal = legal;
      state.baselineSite = JSON.stringify(site, null, 2);
      state.baselineLegal = JSON.stringify(legal, null, 2);
      state.stagedMedia = {};
      state.undoStack = [];
      state.redoStack = [];
      saveDraft();
      updateHistoryButtons();
      updateDirtyBadge();
      renderSidebar();
      syncPreview();
      showToast('Synced latest content from GitHub');
    } catch (err) {
      alert(`Could not pull from GitHub:\n${err.message}`);
    }
  }

  function exportJsonBackup() {
    const bundle = {
      exportedAt: new Date().toISOString(),
      site: state.site,
      legal: state.legal
    };
    const blob = new Blob([JSON.stringify(bundle, null, 2)], { type: 'application/json' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `femboy-hangout-backup-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(a.href);
    showToast('Downloaded JSON backup');
  }

  function importJsonBackup(file) {
    const reader = new FileReader();
    reader.onload = () => {
      try {
        const parsed = JSON.parse(String(reader.result || ''));
        if (parsed.site && parsed.legal) {
          mutateStructure(() => {
            state.site = parsed.site;
            state.legal = parsed.legal;
            state.selectedSectionId = null;
          });
          showToast('Imported full site & legal backup');
        } else if (parsed.sections && parsed.brand) {
          mutateStructure(() => {
            state.site = parsed;
            state.selectedSectionId = null;
          });
          showToast('Imported site.json');
        } else if (parsed.documents) {
          mutateStructure(() => {
            state.legal = parsed;
          });
          showToast('Imported legal.json');
        } else {
          throw new Error('Unrecognized JSON format.');
        }
      } catch (err) {
        alert(`Import failed: ${err.message}`);
      }
    };
    reader.readAsText(file);
  }

  /* ========================================================================
     Bootstrap & Event Bindings
     ======================================================================== */

  async function init() {
    loadSavedGithubConfig();

    // Load baseline content from live repo files
    try {
      const [siteRes, legalRes] = await Promise.all([
        fetch('../data/site.json', { cache: 'no-store' }),
        fetch('../data/legal.json', { cache: 'no-store' })
      ]);
      if (!siteRes.ok || !legalRes.ok) {
        throw new Error(`HTTP ${siteRes.status}/${legalRes.status}`);
      }
      const site = await siteRes.json();
      const legal = await legalRes.json();

      state.site = site;
      state.legal = legal;
      state.baselineSite = JSON.stringify(site, null, 2);
      state.baselineLegal = JSON.stringify(legal, null, 2);

      // Restore unsaved local draft if present
      try {
        const rawDraft = localStorage.getItem(DRAFT_KEY);
        if (rawDraft) {
          const draft = JSON.parse(rawDraft);
          if (draft.site && draft.legal) {
            state.site = draft.site;
            state.legal = draft.legal;
            showToast('Restored unsaved local draft');
          }
        }
      } catch (_) {
        // ignore bad draft
      }
    } catch (err) {
      document.getElementById('sidebar-content').innerHTML =
        `<div class="alert-banner error"><i class="fas fa-circle-exclamation"></i><span>Could not load <code>data/site.json</code>. Make sure you opened Studio via HTTP/HTTPS (e.g. your deployed site or local dev server).</span></div>`;
      console.error(err);
      return;
    }

    // Helper for accessible WAI-ARIA tablist keyboard navigation (ArrowLeft/ArrowRight/Home/End)
    const bindStudioTablist = (tablistEl, onActivate) => {
      if (!tablistEl) return;
      const tabs = Array.from(tablistEl.querySelectorAll('[role="tab"]'));
      tablistEl.addEventListener('keydown', (e) => {
        if (!['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(e.key)) return;
        const idx = tabs.indexOf(document.activeElement);
        if (idx < 0) return;
        e.preventDefault();
        let nextIdx = idx;
        if (e.key === 'Home') nextIdx = 0;
        else if (e.key === 'End') nextIdx = tabs.length - 1;
        else if (e.key === 'ArrowRight') nextIdx = (idx + 1) % tabs.length;
        else if (e.key === 'ArrowLeft') nextIdx = (idx - 1 + tabs.length) % tabs.length;
        onActivate(tabs[nextIdx]);
        tabs[nextIdx].focus();
      });
    };

    // Bind topbar page switcher
    document.querySelectorAll('[data-page-tab]').forEach((btn) => {
      btn.addEventListener('click', () => switchPage(btn.dataset.pageTab));
    });
    bindStudioTablist(document.getElementById('page-tabs-list'), (tab) => switchPage(tab.dataset.pageTab));

    // Bind sidebar tabs (Home)
    const activateSideTab = (btn) => {
      state.activeSideTab = btn.dataset.sideTab;
      if (state.activeSideTab !== 'sections') state.selectedSectionId = null;
      document.querySelectorAll('[data-side-tab]').forEach((b) => {
        const active = b === btn;
        b.classList.toggle('active', active);
        b.setAttribute('aria-selected', String(active));
        b.setAttribute('tabindex', active ? '0' : '-1');
      });
      renderSidebar(true);
    };
    document.querySelectorAll('[data-side-tab]').forEach((btn) => {
      btn.addEventListener('click', () => activateSideTab(btn));
    });
    bindStudioTablist(document.getElementById('home-sidebar-tabs'), activateSideTab);

    // Bind viewport switcher
    document.querySelectorAll('[data-viewport]').forEach((btn) => {
      btn.addEventListener('click', () => {
        state.viewport = btn.dataset.viewport;
        document.querySelectorAll('[data-viewport]').forEach((b) => {
          const active = b === btn;
          b.classList.toggle('active', active);
          b.setAttribute('aria-pressed', String(active));
        });
        const wrap = document.getElementById('preview-frame-wrap');
        wrap.className = `preview-frame-wrap viewport-${state.viewport}`;
      });
    });

    // Bind preview light/dark toggle
    document.querySelectorAll('[data-preview-mode]').forEach((btn) => {
      btn.addEventListener('click', () => {
        state.previewMode = btn.dataset.previewMode;
        document.querySelectorAll('[data-preview-mode]').forEach((b) => {
          const active = b === btn;
          b.classList.toggle('active', active);
          b.setAttribute('aria-pressed', String(active));
        });
        syncPreview();
      });
    });

    // Bind Select vs Browse mode in preview
    document.querySelectorAll('[data-click-mode]').forEach((btn) => {
      btn.addEventListener('click', () => {
        state.editClickMode = btn.dataset.clickMode === 'edit';
        document.querySelectorAll('[data-click-mode]').forEach((b) => {
          const active = b === btn;
          b.classList.toggle('active', active);
          b.setAttribute('aria-pressed', String(active));
        });
        syncPreview();
      });
    });

    // Bind Undo / Redo + keyboard shortcuts (native <dialog> handles Escape automatically)
    document.getElementById('undo-btn').addEventListener('click', undo);
    document.getElementById('redo-btn').addEventListener('click', redo);
    window.addEventListener('keydown', (e) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'z') {
        if (document.activeElement && /^(INPUT|TEXTAREA)$/.test(document.activeElement.tagName)) return;
        e.preventDefault();
        if (e.shiftKey) redo();
        else undo();
      }
    });

    // Native popover="auto" overflow menu with keyboard navigation & non-anchor positioning fallback
    const moreBtn = document.getElementById('more-menu-btn');
    const moreMenu = document.getElementById('more-menu');
    const supportsPopover = Object.hasOwn(HTMLElement.prototype, 'popover') && typeof moreMenu.showPopover === 'function';
    const supportsAnchor = window.CSS?.supports?.('position-area', 'block-end');
    let enterMenuOnOpen = false;

    const getMenuItems = () => Array.from(moreMenu.querySelectorAll('[role="menuitem"]:not([disabled])'));

    const positionMenuFallback = () => {
      if (supportsAnchor) return;
      const btnRect = moreBtn.getBoundingClientRect();
      const menuRect = moreMenu.getBoundingClientRect();
      const top = Math.min(window.innerHeight - menuRect.height - 8, btnRect.bottom + 6);
      const left = Math.max(8, Math.min(window.innerWidth - menuRect.width - 8, btnRect.right - menuRect.width));
      moreMenu.style.top = `${Math.max(8, top)}px`;
      moreMenu.style.left = `${left}px`;
    };

    const closeMoreMenu = () => {
      if (supportsPopover) {
        if (moreMenu.matches(':popover-open')) moreMenu.hidePopover();
      } else {
        moreMenu.classList.remove('open');
        moreBtn.setAttribute('aria-expanded', 'false');
      }
    };

    if (supportsPopover) {
      moreMenu.addEventListener('toggle', (e) => {
        const isOpen = e.newState === 'open';
        moreBtn.setAttribute('aria-expanded', String(isOpen));
        if (isOpen) {
          positionMenuFallback();
          if (enterMenuOnOpen) {
            enterMenuOnOpen = false;
            getMenuItems()[0]?.focus();
          }
        }
      });
    } else {
      moreBtn.addEventListener('click', (e) => {
        e.stopPropagation();
        const open = moreMenu.classList.toggle('open');
        moreBtn.setAttribute('aria-expanded', String(open));
        if (open) {
          positionMenuFallback();
          if (enterMenuOnOpen) {
            enterMenuOnOpen = false;
            getMenuItems()[0]?.focus();
          }
        }
      });
      document.addEventListener('click', (e) => {
        if (moreMenu.classList.contains('open') && !moreMenu.contains(e.target) && !moreBtn.contains(e.target)) {
          closeMoreMenu();
        }
      });
    }

    moreBtn.addEventListener('keydown', (e) => {
      if (e.key === 'ArrowDown' || e.key === 'Enter' || e.key === ' ') {
        enterMenuOnOpen = true;
        if (e.key === 'ArrowDown') {
          e.preventDefault();
          if (supportsPopover) {
            if (!moreMenu.matches(':popover-open')) moreMenu.showPopover();
            else getMenuItems()[0]?.focus();
          } else if (!moreMenu.classList.contains('open')) {
            moreBtn.click();
          } else {
            getMenuItems()[0]?.focus();
          }
        }
      }
    });

    moreMenu.addEventListener('keydown', (e) => {
      if (['ArrowDown', 'ArrowUp', 'Home', 'End'].includes(e.key)) {
        const items = getMenuItems();
        if (!items.length) return;
        e.preventDefault();
        const current = items.indexOf(document.activeElement);
        let next = 0;
        if (e.key === 'Home') next = 0;
        else if (e.key === 'End') next = items.length - 1;
        else if (e.key === 'ArrowDown') next = current < 0 ? 0 : (current + 1) % items.length;
        else if (e.key === 'ArrowUp') next = current < 0 ? items.length - 1 : (current - 1 + items.length) % items.length;
        items[next].focus();
      } else if (e.key === 'Escape' && !supportsPopover) {
        e.preventDefault();
        closeMoreMenu();
        moreBtn.focus();
      } else if (e.key === 'Tab') {
        closeMoreMenu();
      }
    });

    moreMenu.addEventListener('click', (e) => {
      if (e.target.closest('[role="menuitem"]')) closeMoreMenu();
    });

    document.getElementById('help-guide-btn').addEventListener('click', () => openModal('modal-help'));
    document.getElementById('act-open-guide').addEventListener('click', () => openModal('modal-help'));
    document.getElementById('help-open-gh-btn').addEventListener('click', () => {
      closeAllModals();
      openGithubModal();
    });
    document.getElementById('act-pull-github').addEventListener('click', pullLatestFromGithub);
    document.getElementById('act-export-json').addEventListener('click', exportJsonBackup);
    document.getElementById('act-import-json').addEventListener('click', () => {
      document.getElementById('hidden-import-input').click();
    });
    document.getElementById('act-reset-draft').addEventListener('click', () => {
      if (!confirm('Discard all unsaved local edits and reload from saved files?')) return;
      localStorage.removeItem(DRAFT_KEY);
      state.site = JSON.parse(state.baselineSite);
      state.legal = JSON.parse(state.baselineLegal);
      state.stagedMedia = {};
      state.selectedSectionId = null;
      state.undoStack = [];
      state.redoStack = [];
      updateHistoryButtons();
      updateDirtyBadge();
      renderSidebar(true);
      syncPreview();
      showToast('Reset to saved version');
    });

    // Hidden file inputs
    document.getElementById('hidden-import-input').addEventListener('change', (e) => {
      if (e.target.files && e.target.files[0]) importJsonBackup(e.target.files[0]);
      e.target.value = '';
    });
    document.getElementById('hidden-image-input').addEventListener('change', (e) => {
      if (e.target.files && e.target.files[0]) handleImageFile(e.target.files[0]);
      e.target.value = '';
    });

    // GitHub & Publish modal triggers
    document.getElementById('connect-gh-btn').addEventListener('click', openGithubModal);
    document.getElementById('publish-btn').addEventListener('click', openPublishModal);
    document.getElementById('gh-verify-save-btn').addEventListener('click', handleVerifyGithub);
    document.getElementById('gh-disconnect-btn').addEventListener('click', () => {
      state.gh.token = '';
      state.gh.user = null;
      saveGithubConfig();
      closeAllModals();
      showToast('Disconnected GitHub');
    });

    document.querySelectorAll('[data-publish-mode]').forEach((btn) => {
      btn.addEventListener('click', () => {
        state.publishMode = btn.dataset.publishMode;
        document.querySelectorAll('[data-publish-mode]').forEach((b) => {
          const active = b === btn;
          b.classList.toggle('active', active);
          b.setAttribute('aria-pressed', String(active));
        });
        const hint = document.getElementById('publish-mode-hint');
        if (hint) {
          hint.innerHTML =
            state.publishMode === 'direct'
              ? `Commits straight to <code>${escapeHtml(state.gh.branch)}</code> — Cloudflare automatically deploys within seconds.`
              : `Creates a new branch and opens a Pull Request against <code>${escapeHtml(state.gh.branch)}</code> for review.`;
        }
      });
    });

    document.getElementById('confirm-publish-btn').addEventListener('click', handleConfirmPublish);

    // Close modal buttons & Safari fallback for <dialog closedby="any">
    document.querySelectorAll('[data-close-modal]').forEach((btn) => btn.addEventListener('click', closeAllModals));
    if (typeof HTMLDialogElement !== 'undefined' && !('closedBy' in HTMLDialogElement.prototype)) {
      const outside = (e, dialog) => {
        const r = dialog.getBoundingClientRect();
        return e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom;
      };
      document.querySelectorAll('dialog[closedby="any"]').forEach((dialog) => {
        let pressedOutside = false;
        dialog.addEventListener('pointerdown', (e) => { pressedOutside = outside(e, dialog); });
        dialog.addEventListener('pointerup', (e) => {
          if (pressedOutside && outside(e, dialog)) dialog.close();
        });
      });
    }

    // Listen to preview iframe messages (strict same-origin verification)
    window.addEventListener('message', (event) => {
      if (event.origin !== window.location.origin) return;
      const msg = event.data;
      if (!msg || typeof msg !== 'object') return;
      if (msg.type === 'FH_PREVIEW_READY') {
        syncPreview();
      } else if (msg.type === 'FH_SECTION_CLICKED' && msg.sectionId && state.activePage === 'home') {
        state.activeSideTab = 'sections';
        state.selectedSectionId = msg.sectionId;
        document.querySelectorAll('[data-side-tab]').forEach((b) => {
          const active = b.dataset.sideTab === 'sections';
          b.classList.toggle('active', active);
          b.setAttribute('aria-selected', String(active));
          b.setAttribute('tabindex', active ? '0' : '-1');
        });
        renderSidebar(true);
      } else if (msg.type === 'FH_NAVIGATE_PAGE' && msg.page) {
        switchPage(msg.page);
      }
    });

    // Warn before leaving if there are unpublished image uploads in memory
    window.addEventListener('beforeunload', (e) => {
      if (Object.keys(state.stagedMedia).length > 0) {
        e.preventDefault();
        e.returnValue = '';
      }
    });

    updateHistoryButtons();
    updateDirtyBadge();
    renderSidebar(true);
    syncPreview();
  }

  document.addEventListener('DOMContentLoaded', init);
})();
