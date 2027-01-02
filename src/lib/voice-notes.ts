/** DOM-only discovery. IDs stay in memory; no audio or message text is read. */
import { recoverCachedVoice, CacheUnavailable, newLookupTrace, formatLookupTrace, sameSerializedId } from './cached-voice';

const ROW = '[data-id]';
const CONTROL = 'data-wa-transcriber-control';
const PROGRESS = '[role="slider"]';
const STATUS = '[data-icon="ptt-status"]';
const VOICE_LABELS = new Set([
  'voice message', 'play voice message', 'pause voice message', 'download voice message',
  'voice note progress slider', 'mensaje de voz', 'reproducir mensaje de voz',
  'pausar mensaje de voz', 'descargar mensaje de voz',
  'control deslizante de progreso de mensaje de voz', 'progreso del mensaje de voz',
]);

/** Current bare IDs and the older serialized key. Do not parse or expose the ID. */
export function isMessageId(id: string | null): id is string {
  return id !== null && /^(?:[A-Za-z0-9]{8,128}|(?:true|false)_[^\s_]+_[^\s]{1,192})$/.test(id);
}

interface VoiceNote {
  row: HTMLElement;
  id: string;
  player: HTMLElement | null;
}

function owned(row: HTMLElement, selector: string): HTMLElement[] {
  return Array.from(row.querySelectorAll<HTMLElement>(selector))
    .filter(element => element.closest(ROW) === row);
}

function identify(row: HTMLElement): VoiceNote | null {
  const id = row.getAttribute('data-id');
  if (!isMessageId(id)) return null;
  const sliders = owned(row, PROGRESS);
  const labels = owned(row, '[aria-label]').filter(element =>
    VOICE_LABELS.has((element.getAttribute('aria-label') ?? '').trim().toLowerCase()));
  const anchor = owned(row, STATUS)[0] ?? labels.find(element => !element.matches(PROGRESS)) ?? labels[0];
  if (!anchor || sliders.length === 0) return null;

  // Locate the smallest full player container, not the slider or a button.
  if (anchor.matches(PROGRESS)) return { row, id, player: null };
  const slider = sliders[0];
  let parent = slider.parentElement;
  while (parent && parent !== row) {
    if (parent.contains(anchor) && !parent.matches('button, [role="button"], [role="slider"]')) {
      return { row, id, player: parent };
    }
    parent = parent.parentElement;
  }
  return { row, id, player: null };
}

function findNotes(panel: HTMLElement): VoiceNote[] {
  const notes: VoiceNote[] = [];
  const ids = new Set<string>();
  for (const row of panel.querySelectorAll<HTMLElement>(ROW)) {
    // A quoted message can contain another data-id. It is not a separate voice note.
    const outer = row.parentElement?.closest(ROW);
    let equivalent: string | null = null;
    if (outer && panel.contains(outer)) {
      // A directly owning row may carry the full form of the same ID.
      // Check exact identity before inspecting nested controls. Reject
      // unrelated quotes and an owner with its own separate player.
      if (outer.parentElement?.closest(ROW)) continue;
      const outerId = outer.getAttribute('data-id');
      const rowId = row.getAttribute('data-id');
      if (sameSerializedId(outerId, rowId)) equivalent = outerId;
      else if (sameSerializedId(rowId, outerId)) equivalent = rowId;
      else continue;
      if (identify(outer as HTMLElement)) continue;
      const equivalentChildren = [...outer.querySelectorAll(ROW)].filter(child =>
        child.parentElement?.closest(ROW) === outer &&
        (sameSerializedId(outerId, child.getAttribute('data-id')) ||
         sameSerializedId(child.getAttribute('data-id'), outerId)));
      if (equivalentChildren.length !== 1) continue;
    }
    const note = identify(row);
    if (!note) continue;
    if (equivalent) note.id = equivalent;
    if (ids.has(note.id)) continue;
    ids.add(note.id);
    notes.push(note);
  }
  return notes;
}

/** Prefer a vertical container within the message, outside the complete player.
 * Do not infer the duration or other controls by reading message text. */
function findControlLane(row: HTMLElement, player: HTMLElement | null): HTMLElement {
  const win = row.ownerDocument.defaultView;
  if (!win) return row;
  const vertical = (element: HTMLElement) => {
    const css = win.getComputedStyle(element);
    return css.display === 'block' || css.display === 'flow-root' ||
      (css.display === 'flex' && css.flexDirection.startsWith('column'));
  };
  let lane: HTMLElement | null = null;
  let bubble: HTMLElement | null = null;
  let element: HTMLElement | null = player?.parentElement ?? row;
  while (element && row.contains(element)) {
    if (vertical(element)) {
      lane = element;
      const background = win.getComputedStyle(element).backgroundColor;
      if (!bubble && background !== 'transparent' && background !== 'rgba(0, 0, 0, 0)') bubble = element;
    }
    if (element === row) break;
    element = element.parentElement;
  }
  return bubble ?? lane ?? row;
}

let cacheBusy = false;

function makeControl(doc: Document, id: string, row: HTMLElement): HTMLElement {
  const host = doc.createElement('div');
  host.setAttribute(CONTROL, '');
  const shadow = host.attachShadow({ mode: 'open' });
  const style = doc.createElement('style');
  style.textContent = `
    :host { display: block; box-sizing: border-box; clear: both;
      max-inline-size: 100%; min-inline-size: 0; margin-block-start: 4px; padding-inline-start: 2px; color: inherit; }
    button { display: inline-flex; align-items: center; gap: 6px;
      box-sizing: border-box; max-inline-size: 100%; font-family: inherit; font-size: 13px;
      font-weight: 600; line-height: 1.3; color: inherit;
      background: color-mix(in srgb, currentColor 10%, transparent);
      border: 1px solid color-mix(in srgb, currentColor 55%, transparent);
      border-radius: 7px; padding: 5px 10px; min-block-size: 34px; cursor: pointer;
      text-align: start; overflow-wrap: anywhere; }
    button:hover { background: color-mix(in srgb, currentColor 16%, transparent); }
    button:focus-visible { outline: 2px solid currentColor; outline-offset: 2px; }
    svg { inline-size: 16px; block-size: 16px; flex: none; }
    p { font: inherit; font-size: 12px; line-height: 1.3; color: inherit;
      margin: 6px 0 4px; overflow-wrap: anywhere; }
    .diagnostic-button { font-size: 12px; min-block-size: 30px; }
    pre { font: 12px/1.4 monospace; margin: 6px 0; white-space: pre-wrap; overflow-wrap: anywhere; }
    [hidden] { display: none !important; }
  `;
  const button = doc.createElement('button');
  button.type = 'button';
  const icon = doc.createElementNS('http://www.w3.org/2000/svg', 'svg');
  icon.setAttribute('viewBox', '0 0 16 16');
  icon.setAttribute('aria-hidden', 'true');
  icon.setAttribute('focusable', 'false');
  const strokes = doc.createElementNS(icon.namespaceURI, 'path');
  strokes.setAttribute('d', 'M3 3h10M3 6.5h7M3 10h10M3 13.5h7');
  strokes.setAttribute('fill', 'none');
  strokes.setAttribute('stroke', 'currentColor');
  strokes.setAttribute('stroke-width', '1.6');
  strokes.setAttribute('stroke-linecap', 'round');
  icon.append(strokes);
  const label = doc.createElement('span');
  label.textContent = 'Transcribir';
  button.append(icon, label);
  const status = doc.createElement('p');
  status.id = 'transcription-status';
  status.setAttribute('role', 'status');
  status.hidden = true;
  const diagnostic = doc.createElement('button');
  diagnostic.type = 'button';
  diagnostic.className = 'diagnostic-button';
  diagnostic.textContent = 'Detalles técnicos';
  diagnostic.hidden = true;
  const details = doc.createElement('pre');
  details.id = 'schema-details';
  details.hidden = true;
  diagnostic.setAttribute('aria-controls', details.id);
  diagnostic.setAttribute('aria-expanded', 'false');
  details.setAttribute('aria-live', 'polite');
  // Native timestamps may be anchored to the bubble's bottom edge.
  // Reserve our own space without moving or editing native nodes.
  const reserveTimestamp = () => {
    if (status.hidden) { host.style.paddingBlockEnd = ''; return; }
    let minimum = 24;
    for (const child of row.querySelectorAll<HTMLElement>('*')) {
      if (child === host || child.contains(host) || host.contains(child)) continue;
      const css = doc.defaultView?.getComputedStyle(child);
      if (css?.position === 'absolute' && css.bottom !== 'auto') {
        const height = child.getBoundingClientRect().height;
        if (height > 0 && height <= 64) minimum = Math.max(minimum, Math.ceil(height) + 10);
      }
    }
    host.style.paddingBlockEnd = minimum + 'px';
  };
  let lookupTrace: ReturnType<typeof newLookupTrace> | null = null;
  diagnostic.addEventListener('click', event => {
    event.preventDefault();
    event.stopPropagation();
    if (!details.hidden) { details.hidden = true; details.textContent = ''; diagnostic.setAttribute('aria-expanded', 'false'); return; }
    details.hidden = false;
    diagnostic.setAttribute('aria-expanded', 'true');
    details.textContent = lookupTrace ? formatLookupTrace(lookupTrace) : 'Sin comprobación local.';
    reserveTimestamp();
  });
  button.setAttribute('aria-controls', status.id);
  button.setAttribute('aria-expanded', 'false');
  button.addEventListener('click', async event => {
    event.preventDefault();
    event.stopPropagation();
    if (!status.hidden) {
      status.hidden = true;
      status.textContent = '';
      diagnostic.hidden = true;
      diagnostic.setAttribute('aria-expanded', 'false');
      details.hidden = true;
      details.textContent = '';
      lookupTrace = null;
      reserveTimestamp();
      button.setAttribute('aria-expanded', 'false');
      return;
    }
    status.hidden = false;
    reserveTimestamp();
    button.setAttribute('aria-expanded', 'true');
    if (cacheBusy) { status.textContent = 'Hay otra comprobación en curso. Intenta nuevamente.'; return; }
    cacheBusy = true;
    button.disabled = true;
    status.textContent = 'Comprobando audio local…';
    lookupTrace = newLookupTrace(row.getAttribute('data-id') ?? '', id);
    try {
      // Only verify on explicit click; bytes stay in memory and are discarded.
      const audio = await recoverCachedVoice(id, lookupTrace);
      status.textContent = audio ? 'Audio local verificado. Transcripción pendiente.' : 'Audio no disponible en la caché local.';
    } catch (error) {
      status.textContent = error instanceof CacheUnavailable ? error.message : 'No se pudo comprobar el audio local.';
      diagnostic.hidden = false;
    } finally {
      cacheBusy = false;
      button.disabled = false;
      reserveTimestamp();
    }
  });
  for (const type of ['pointerdown', 'pointerup', 'mousedown', 'mouseup', 'click']) {
    host.addEventListener(type, event => event.stopPropagation());
  }
  shadow.append(style, button, status, diagnostic, details);
  return host;
}

/** Reconcile only rendered rows, including recycled and replaced conversation DOM. */
export function observeVoiceNotes(doc: Document): () => void {
  const win = doc.defaultView;
  if (!win || !doc.body) return () => {};
  type Mounted = { id: string; player: HTMLElement | null; host: HTMLElement };
  const mounted = new Map<HTMLElement, Mounted>();
  let panel: HTMLElement | null = null;
  let scheduled: number | null = null;
  let disposed = false;

  function reconcile() {
    scheduled = null;
    if (disposed) return;
    const current = doc.getElementById('main');
    if (current !== panel) {
      for (const item of mounted.values()) item.host.remove();
      mounted.clear();
      panel = current;
    }
    const notes = panel ? findNotes(panel) : [];
    const desired = new Map(notes.map(note => [note.row, note]));
    for (const [row, item] of mounted) {
      const note = desired.get(row);
      if (!note || note.id !== item.id || note.player !== item.player || !row.contains(item.host)) {
        item.host.remove();
        mounted.delete(row);
      }
    }
    for (const note of notes) {
      if (mounted.has(note.row)) continue;
      const host = makeControl(doc, note.id, note.row);
      const lane = findControlLane(note.row, note.player);
      // Append after the lane's native children, so a duration adjacent to
      // the player is not separated from its controls. Account for controls
      // positioned just below their layout boxes without changing native DOM.
      const bottom = Math.max(0, ...Array.from(lane.querySelectorAll<HTMLElement>('*'), child =>
        child.getBoundingClientRect().bottom));
      lane.append(host);
      const extra = Math.ceil(bottom - host.getBoundingClientRect().top);
      if (extra > 0) host.style.marginBlockStart = (extra + 4) + 'px';
      mounted.set(note.row, { id: note.id, player: note.player, host });
    }
  }

  function isOwnControl(node: Node): boolean {
    return node instanceof Element && Boolean(node.closest(`[${CONTROL}]`));
  }

  const observer = new MutationObserver(records => {
    const current = doc.getElementById('main');
    const changed = current !== panel || (current !== null && records.some(record => {
      if (!current.contains(record.target) || isOwnControl(record.target)) return false;
      if (record.type !== 'childList') return true;
      return [...record.addedNodes, ...record.removedNodes].some(node => !isOwnControl(node));
    }));
    // A framework may remove only our host during a re-render. Restore it once.
    const detached = [...mounted.entries()].some(([row, item]) => row.isConnected && !row.contains(item.host));
    if ((changed || detached) && scheduled === null) scheduled = win.requestAnimationFrame(reconcile);
  });
  observer.observe(doc.body, {
    childList: true, subtree: true, attributes: true,
    attributeFilter: ['id', 'data-id', 'data-icon', 'aria-label', 'role'],
  });
  reconcile();
  return () => {
    disposed = true;
    observer.disconnect();
    if (scheduled !== null) win.cancelAnimationFrame(scheduled);
    for (const item of mounted.values()) item.host.remove();
    mounted.clear();
  };
}
