/** DOM-only discovery. IDs stay in memory; no audio or message text is read. */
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
    if (outer && panel.contains(outer)) continue;
    const note = identify(row);
    if (!note || ids.has(note.id)) continue;
    ids.add(note.id);
    notes.push(note);
  }
  return notes;
}

function makeControl(doc: Document): HTMLElement {
  const host = doc.createElement('div');
  host.setAttribute(CONTROL, '');
  const shadow = host.attachShadow({ mode: 'open' });
  const style = doc.createElement('style');
  style.textContent = `
    :host { display: block; margin-block: 4px; color-scheme: light dark; }
    button { font: 600 13px/1.3 system-ui, sans-serif; color: CanvasText;
      background: Canvas; border: 1px solid GrayText; border-radius: 6px;
      padding: 7px 12px; min-height: 36px; cursor: pointer; }
    button:focus-visible { outline: 2px solid Highlight; outline-offset: 2px; }
    p { font: 13px/1.4 system-ui, sans-serif; color: inherit; margin: 5px 0; }
  `;
  const button = doc.createElement('button');
  button.type = 'button';
  button.textContent = 'Transcribir';
  const status = doc.createElement('p');
  status.setAttribute('role', 'status');
  status.hidden = true;
  button.addEventListener('click', event => {
    event.preventDefault();
    event.stopPropagation();
    // No capture and no playback until the local engine is implemented.
    status.textContent = 'La transcripción local aún no está disponible.';
    status.hidden = false;
  });
  for (const type of ['pointerdown', 'pointerup', 'mousedown', 'mouseup', 'click']) {
    host.addEventListener(type, event => event.stopPropagation());
  }
  shadow.append(style, button, status);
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
      const host = makeControl(doc);
      if (note.player && note.player.parentElement) note.player.after(host);
      else note.row.append(host);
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
