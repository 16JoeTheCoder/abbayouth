// Team › MCP Console: runtime toggles, API key minting/revocation with 1-click Copy Config,
// 24h/7d KPIs, and filterable recent tool call logs.
import { h, api, act, toast, confirmDlg, field, fmtTime } from './ui.js';
import { svg, ICON } from './app.js';

// Keep newly minted plaintext tokens in-memory for the current tab so 1-click Copy Config uses the real secret.
const SESSION_TOKENS = new Map();

const ago = (ms) => {
  if (!ms) return 'Never';
  const m = Math.round((Date.now() - ms) / 60000);
  if (m < 1) return 'Just now';
  if (m < 60) return `${m}m ago`;
  const hr = Math.round(m / 60);
  if (hr < 24) return `${hr}h ago`;
  const d = Math.round(hr / 24);
  return d === 1 ? 'Yesterday' : d < 14 ? `${d}d ago` : fmtTime(ms).slice(0, 10);
};

const mcpConfigJson = (endpoint, token, actorName) =>
  JSON.stringify(
    {
      mcpServers: {
        abbayouth: {
          url: endpoint,
          headers: {
            Authorization: `Bearer ${token}`,
            'X-MCP-Actor': actorName || 'agent',
          },
        },
      },
    },
    null,
    2,
  );

async function copyText(text, okMsg) {
  try {
    await navigator.clipboard.writeText(text);
    toast(okMsg);
  } catch {
    prompt('Copy to clipboard:', text);
  }
}

function toggleSwitch(on, label, onchange) {
  const b = h('button.sw', { type: 'button', role: 'switch', 'aria-checked': String(!!on), 'aria-label': label }, h('span'));
  b.onclick = async (e) => {
    e.preventDefault();
    const next = b.getAttribute('aria-checked') !== 'true';
    b.setAttribute('aria-checked', String(next));
    b.disabled = true;
    try {
      await onchange(next);
    } catch (err) {
      b.setAttribute('aria-checked', String(!next));
      toast(err.message || 'Could not update setting', { err: true });
    } finally {
      b.disabled = false;
    }
  };
  return b;
}

function showMintedDialog(res) {
  const tokenIn = h('input', {
    type: 'text',
    readonly: true,
    value: res.token,
    style: { fontFamily: 'ui-monospace, SFMono-Regular, Menlo, monospace', fontSize: '13px' },
    onclick: (e) => e.currentTarget.select(),
  });
  const cfgPre = h(
    'pre',
    {
      style: {
        margin: 0,
        padding: '12px',
        borderRadius: '8px',
        background: 'var(--bg2, rgba(127,127,127,0.08))',
        border: '1px solid var(--line, #ddd)',
        overflow: 'auto',
        fontSize: '12px',
        lineHeight: 1.45,
        maxHeight: '34vh',
      },
    },
    res.configText,
  );
  const d = h(
    'dialog',
    {
      'aria-label': 'New MCP API key',
      style: { maxWidth: '640px', width: 'calc(100vw - 24px)', maxHeight: '85vh', padding: 0, display: 'flex', flexDirection: 'column', overflow: 'hidden', outline: 'none' },
    },
    h(
      'div',
      { style: { flexShrink: 0, padding: '16px 20px 12px', borderBottom: '1px solid var(--line, #ddd)', display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '10px' } },
      h('div', h('h2', { style: { margin: 0 } }, 'MCP Key Created'), h('p.mute.xs', { style: { margin: '2px 0 0' } }, `${res.key.name} · ${res.key.scope} scope`)),
      h('button.ico', { type: 'button', 'aria-label': 'Close', onclick: () => d.close() }, svg(ICON.x, 18)),
    ),
    h(
      'div',
      { style: { flex: '1 1 auto', minHeight: 0, overflowY: 'auto', padding: '14px 20px', display: 'flex', flexDirection: 'column', gap: '12px' } },
      h('p.small', { style: { margin: 0, padding: '8px 10px', borderRadius: '8px', background: 'var(--warnBg, rgba(234,179,8,0.14))' } }, 'Copy and save this key now — the full secret is only shown once.'),
      field('Bearer Token', tokenIn),
      h('div', h('div.mute.xs', { style: { marginBottom: '6px' } }, 'MCP Client JSON Config (Claude Desktop / Cursor / Windsurf)'), cfgPre),
    ),
    h(
      'div',
      { style: { flexShrink: 0, padding: '12px 20px', borderTop: '1px solid var(--line, #ddd)', display: 'flex', justifyContent: 'flex-end', gap: '8px', flexWrap: 'wrap' } },
      h('button.btn', { type: 'button', onclick: () => copyText(res.token, 'Copied Bearer token') }, 'Copy Token'),
      h('button.btn.pri', { type: 'button', onclick: () => copyText(res.configText, 'Copied MCP JSON config') }, 'Copy Config'),
      h('button.btn.ghost', { type: 'button', onclick: () => d.close() }, 'Done'),
    ),
  );
  d.addEventListener('close', () => d.remove());
  document.body.append(d);
  d.showModal();
}

export async function mcpView(v, _parts, _params, alive = () => true) {
  const data = await api('/api/studio/mcp/overview');
  if (!alive()) return;

  const settings = { ...data.settings };
  const keys = data.keys || [];
  const logs = data.logs || [];
  const kpis = data.kpis || { h24: { calls: 0, errors: 0, dry_runs: 0, avg_ms: 0 }, d7: { calls: 0, errors: 0, dry_runs: 0, avg_ms: 0 } };
  const activeKeys = keys.filter((k) => !k.revoked_at).length;

  const reload = () => mcpView(v, _parts, _params, alive);

  // ---- 3 Toggle Switches
  const toggleDefs = [
    ['enabled', 'MCP Endpoint Enabled', 'Allow AI agents to connect to /api/mcp. Switching off immediately returns HTTP 503.'],
    ['read_only', 'Global Read-Only Mode', 'Block all mutating tool calls across every key (dry_run: true previews still work).'],
    ['allow_studio_call', 'Allow studio_call Escape Hatch', 'Permit agents to invoke raw /api/studio/* endpoints via the studio_call tool.'],
  ];
  const togglesCard = h(
    'section.panel',
    { style: { padding: '16px', display: 'flex', flexDirection: 'column', gap: '12px' } },
    h('div.row', { style: { justifyContent: 'space-between', alignItems: 'center', gap: '8px', flexWrap: 'wrap' } },
      h('div', h('h2', { style: { margin: 0 } }, 'Runtime Controls'), h('p.mute.small', { style: { margin: '2px 0 0' } }, 'Live kill-switches enforced on every /api/mcp request.')),
      h('span.chip.' + (settings.enabled ? 'okc' : 'bad'), settings.enabled ? 'Online' : 'Disabled (503)')),
    ...toggleDefs.map(([key, title, desc]) =>
      h('label', { style: { display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '14px', paddingTop: '10px', borderTop: '1px solid var(--line, #e5e5e5)', cursor: 'pointer' } },
        h('div', { style: { minWidth: 0 } }, h('div.bold', title), h('div.mute.small', desc)),
        toggleSwitch(settings[key], title, async (next) => {
          await api('/api/studio/mcp/settings', { method: 'PUT', body: { [key]: next } });
          settings[key] = next;
          toast(`${title}: ${next ? 'On' : 'Off'}`);
          if (key === 'enabled') reload();
        })),
    ),
  );

  // ---- KPI Strip (24h / 7d) — 4 balanced cells matching .panel.kpi grid
  const kpiStrip = h(
    'div.panel.kpi',
    h('div', h('span.k', 'Calls (24h)'), h('span.v.num', String(kpis.h24.calls)), h('span.mute.xs', `${kpis.h24.avg_ms} ms avg · ${kpis.h24.dry_runs} dry-run`)),
    h('div', h('span.k', 'Calls (7d)'), h('span.v.num', String(kpis.d7.calls)), h('span.mute.xs', `${kpis.d7.avg_ms} ms avg · ${kpis.d7.dry_runs} dry-run`)),
    h('div', h('span.k', 'Errors (24h / 7d)'), h('span.v.num', `${kpis.h24.errors} / ${kpis.d7.errors}`), h('span.mute.xs', kpis.h24.calls ? `${Math.round((kpis.h24.errors / kpis.h24.calls) * 100)}% 24h error rate` : '0% 24h error rate')),
    h('div', h('span.k', 'Active Keys'), h('span.v.num', String(activeKeys)), h('span.mute.xs', data.has_env_key ? `${keys.length} total + env fallback` : `${keys.length} total`)),
  );

  // ---- Mint Key Dialog
  const openMintDialog = () => {
    const nameIn = h('input', { type: 'text', maxlength: 80, placeholder: 'e.g. Claude Desktop · Merch Bot', required: true });
    const scopeSel = h(
      'select',
      { 'aria-label': 'Key scope' },
      h('option', { value: 'write' }, 'Write (reads + mutations)'),
      h('option', { value: 'read' }, 'Read-only (reads + dry_run previews)'),
    );
    const submitBtn = h('button.btn.pri', { type: 'submit' }, 'Mint Key');
    const form = h(
      'form',
      { style: { display: 'flex', flexDirection: 'column', gap: '12px' } },
      field('Key name', nameIn, 'Used as the default actor label in MCP logs.'),
      field('Scope', scopeSel, 'Read-only keys block all writes unless dry_run: true.'),
      h('div.row', { style: { justifyContent: 'flex-end', gap: '8px', marginTop: '4px' } }, h('button.btn', { type: 'button', onclick: () => d.close() }, 'Cancel'), submitBtn),
    );
    const d = h('dialog', { 'aria-label': 'Mint MCP API key', style: { maxWidth: '460px', width: 'calc(100vw - 24px)' } }, h('h2', 'Mint MCP API Key'), form);
    form.addEventListener('submit', async (e) => {
      e.preventDefault();
      const name = nameIn.value.trim();
      if (!name) return nameIn.focus();
      await act(submitBtn, async () => {
        const res = await api('/api/studio/mcp/keys', { method: 'POST', body: { name, scope: scopeSel.value } });
        SESSION_TOKENS.set(res.key.id, res.token);
        d.close();
        showMintedDialog(res);
        await reload();
      });
    });
    d.addEventListener('close', () => d.remove());
    document.body.append(d);
    d.showModal();
    nameIn.focus();
  };

  // ---- Keys Table
  const KEY_COLS = 'minmax(140px,1.4fr) minmax(115px,1fr) 74px 74px 86px 180px';
  const keyRows = keys.length
    ? keys.map((k) => {
        const revoked = !!k.revoked_at;
        const copyCfgBtn = h(
          'button.btn.sm',
          {
            type: 'button',
            disabled: revoked,
            onclick: () => {
              const saved = SESSION_TOKENS.get(k.id);
              const tok = saved || `${k.prefix}<PASTE_FULL_KEY>`;
              copyText(mcpConfigJson(data.endpoint, tok, k.name), saved ? 'Copied ready-to-use MCP config' : 'Copied MCP config template (paste your saved key)');
            },
          },
          'Copy Config',
        );
        const revBtn = revoked
          ? h('span.mute.xs', `Revoked ${ago(k.revoked_at)}`)
          : h(
              'button.btn.danger.sm',
              {
                type: 'button',
                onclick: async (e) => {
                  if (!(await confirmDlg(`Revoke key “${k.name}”?`, 'Any agent using this key will immediately get HTTP 401.', { danger: true, ok: 'Revoke key' }))) return;
                  await act(e.currentTarget, () => api(`/api/studio/mcp/keys/${k.id}/revoke`, { method: 'POST' }), 'Key revoked');
                  SESSION_TOKENS.delete(k.id);
                  await reload();
                },
              },
              'Revoke',
            );
        return h(
          'div.tbl',
          { style: { gridTemplateColumns: KEY_COLS, opacity: revoked ? 0.6 : 1 } },
          h('span', h('div.bold.ell', k.name), h('div.mute.xs.ell', `${k.created_by || 'admin'} · ${ago(k.created_at)}`)),
          h('span.num.xs', { style: { fontFamily: 'ui-monospace, SFMono-Regular, Menlo, monospace' } }, `${k.prefix}…`),
          h('span', h('span.chip.' + (k.scope === 'read' ? 'neu' : 'okc'), k.scope)),
          h('span.num', String(k.use_count || 0)),
          h('span.mute.xs', ago(k.last_used_at)),
          h('span', h('div.row', { style: { gap: '6px', flexWrap: 'nowrap' } }, copyCfgBtn, revBtn)),
        );
      })
    : [h('div.empty', 'No API keys minted yet. Click “Mint key” to connect an MCP client.')];

  const keysSection = h(
    'section.panel.cards',
    { style: { overflow: 'hidden' } },
    h(
      'div.row',
      { style: { padding: '14px 16px', justifyContent: 'space-between', alignItems: 'center', gap: '10px', flexWrap: 'wrap' } },
      h('div', h('h2', { style: { margin: 0 } }, 'API Keys'), h('p.mute.xs', { style: { margin: '2px 0 0' } }, 'SHA-256 hashed in D1. Revoking takes effect immediately.')),
      h('button.btn.pri.sm', { type: 'button', onclick: openMintDialog }, svg(ICON.plus, 14, 2.4), 'Mint key'),
    ),
    h('div', { style: { overflowX: 'auto' } },
      h('div', { style: { minWidth: '680px' } },
        h('div.tbl.th', { style: { gridTemplateColumns: KEY_COLS } }, h('span', 'Name'), h('span', 'Prefix'), h('span', 'Scope'), h('span', 'Uses'), h('span', 'Last used'), h('span', 'Actions')),
        ...keyRows)),
  );

  // ---- Filterable Recent Calls Log
  let statusF = 'all';
  let toolF = '';
  let searchQ = '';
  const distinctTools = [...new Set(logs.map((l) => l.tool).filter(Boolean))].sort();
  const logList = h('div');
  const statusSegs = h('div.segs', { role: 'group', 'aria-label': 'Log status filter' });
  const toolSel = h(
    'select',
    { 'aria-label': 'Filter by tool', style: { width: 'auto', minWidth: '150px' } },
    h('option', { value: '' }, 'All tools'),
    ...distinctTools.map((t) => h('option', { value: t }, t)),
  );
  toolSel.onchange = () => { toolF = toolSel.value; drawLogs(); };
  const qIn = h('input', { type: 'search', placeholder: 'Search actor, tool, summary or error…', 'aria-label': 'Search MCP logs' });
  qIn.oninput = () => { searchQ = qIn.value.trim().toLowerCase(); drawLogs(); };

  const LOG_COLS = '106px minmax(100px,1fr) minmax(130px,1.2fr) 94px 66px minmax(160px,1.8fr)';
  const drawLogs = () => {
    statusSegs.replaceChildren(
      ...[['all', 'All'], ['ok', 'OK'], ['err', 'Errors'], ['dry', 'Dry-run']].map(([k, lbl]) =>
        h('button.seg', { type: 'button', 'aria-pressed': String(statusF === k), onclick: () => { statusF = k; drawLogs(); } }, lbl),
      ),
    );
    const filtered = logs.filter((l) => {
      if (statusF === 'ok' && !l.ok) return false;
      if (statusF === 'err' && l.ok) return false;
      if (statusF === 'dry' && !l.dry_run) return false;
      if (toolF && l.tool !== toolF) return false;
      if (searchQ && ![l.actor, l.tool, l.summary, l.error, l.key_id].join(' ').toLowerCase().includes(searchQ)) return false;
      return true;
    });
    logList.replaceChildren(
      ...(filtered.length
        ? filtered.map((l) =>
            h(
              'div.tbl',
              { style: { gridTemplateColumns: LOG_COLS } },
              h('span.mute.num.xs', { title: fmtTime(l.at) }, ago(l.at)),
              h('span.ell.small', l.actor || '—'),
              h('span.ell', h('code', { style: { fontSize: '12px' } }, l.tool || '—'), l.dry_run ? h('span.chip.neu', { style: { marginLeft: '6px' } }, 'dry') : null),
              h('span', h('span.chip.' + (l.ok ? 'okc' : 'bad'), `${l.ok ? 'OK' : 'ERR'}${l.status ? ' ' + l.status : ''}`)),
              h('span.num.mute.xs', `${l.duration_ms ?? 0}ms`),
              h('span.ell.small', { title: l.error || l.summary || '' }, l.error ? h('span', { style: { color: 'var(--err, #b42318)' } }, l.error) : l.summary || '—'),
            ),
          )
        : [h('div.empty', logs.length ? 'No calls match the current filter.' : 'No MCP tool calls recorded yet.')]),
    );
  };
  drawLogs();

  const logsSection = h(
    'section.panel.cards',
    { style: { overflow: 'hidden' } },
    h(
      'div.row',
      { style: { padding: '14px 16px 10px', justifyContent: 'space-between', alignItems: 'center', gap: '10px', flexWrap: 'wrap' } },
      h('div', h('h2', { style: { margin: 0 } }, 'Recent Calls'), h('p.mute.xs', { style: { margin: '2px 0 0' } }, 'Latest 50 tools/call invocations logged to D1.')),
      statusSegs,
    ),
    h('div.row', { style: { padding: '0 16px 12px', gap: '8px', flexWrap: 'wrap' } }, h('div', { style: { flex: '1 1 220px' } }, qIn), toolSel),
    h('div', { style: { overflowX: 'auto' } },
      h('div', { style: { minWidth: '720px' } },
        h('div.tbl.th', { style: { gridTemplateColumns: LOG_COLS } }, h('span', 'When'), h('span', 'Actor'), h('span', 'Tool'), h('span', 'Status'), h('span', 'Time'), h('span', 'Summary / Error')),
        logList)),
  );

  v.replaceChildren(
    h(
      'div.page',
      h(
        'div.page-hd',
        h('div', h('p.se-kick', 'AI Agent Transport'), h('h1', 'MCP Console')),
        h(
          'div.acts',
          h('button.btn', { type: 'button', onclick: () => copyText(data.endpoint, 'Copied MCP endpoint URL') }, svg(ICON.link, 15), 'Copy Endpoint'),
          h('button.btn', { type: 'button', onclick: reload }, 'Refresh'),
        ),
      ),
      kpiStrip,
      togglesCard,
      keysSection,
      logsSection,
    ),
  );
}
