import React, { useEffect, useState } from 'react';
import { products } from './catalog.mjs';

const SHORT_CODES = {
  os: 'SYS',
  crm: 'CRM',
  hr: 'HR',
  pos: 'POS',
  inventory: 'INV',
  finance: 'FIN',
  grow: 'GRW',
  projects: 'PRJ',
  flow: 'FLW',
  insight: 'KPI',
  pay: 'PAY',
  ai: 'AI',
  enterprise: 'ENT',
};

const QUICK_PINNED = ['os', 'crm', 'pos', 'inventory', 'finance', 'ai'];

export function LandingPage({ onLaunchWorkspace }) {
  const [clock, setClock] = useState(() => new Date().toLocaleTimeString([], { hour12: false }));
  const [command, setCommand] = useState('');
  const [terminalLog, setTerminalLog] = useState([
    { type: 'green', text: 'VARDAAN_OS KERNEL v0.1 // CRT-TTY1 READY' },
    { type: 'normal', text: `MOUNTED ${products.length} LOCAL WORKSPACE APPLICATIONS.` },
    { type: 'amber', text: 'TYPE "run pos", "open crm", OR "ls" — OR CLICK ANY APP ICON.' },
  ]);

  useEffect(() => {
    const timer = setInterval(() => {
      setClock(new Date().toLocaleTimeString([], { hour12: false }));
    }, 1000);
    return () => clearInterval(timer);
  }, []);

  function runTerminalCommand(raw) {
    const trimmed = raw.trim();
    if (!trimmed) return;
    const lower = trimmed.toLowerCase();

    if (lower === 'help' || lower === '?') {
      setTerminalLog((prev) => [
        ...prev,
        { type: 'normal', text: `> ${trimmed}` },
        { type: 'green', text: 'COMMANDS: open <app>, run <app>, ls, clear' },
      ]);
      return;
    }

    if (lower === 'clear' || lower === 'cls') {
      setTerminalLog([]);
      return;
    }

    if (lower === 'ls' || lower === 'apps') {
      const list = products.map((p) => p.id).join('  ');
      setTerminalLog((prev) => [
        ...prev,
        { type: 'normal', text: `> ${trimmed}` },
        { type: 'green', text: list },
      ]);
      return;
    }

    const matched = products.find(
      (item) =>
        lower === item.id ||
        lower === `open ${item.id}` ||
        lower === `run ${item.id}` ||
        lower.includes(item.id),
    );

    if (matched) {
      setTerminalLog((prev) => [
        ...prev,
        { type: 'normal', text: `> ${trimmed}` },
        { type: 'green', text: `BOOTING /dev/vardaan/${matched.id} (${matched.name})...` },
      ]);
      onLaunchWorkspace(matched.id);
      return;
    }

    setTerminalLog((prev) => [
      ...prev,
      { type: 'normal', text: `> ${trimmed}` },
      { type: 'amber', text: `ERR: UNKNOWN TARGET "${trimmed}". TRY "ls" OR "run pos".` },
    ]);
  }

  function handleSubmit(event) {
    event.preventDefault();
    runTerminalCommand(command);
    setCommand('');
  }

  return (
    <div className="crt-desktop">
      <header className="crt-menubar">
        <div className="crt-menubar-left">
          <span className="crt-sys-badge">■ VARDAAN_OS</span>
          <span className="crt-sys-meta">TTY1 // RETRO CRT WORKSPACE</span>
          <span className="crt-sys-meta">APPS: {products.length} READY</span>
        </div>
        <div className="crt-menubar-right">
          <span className="crt-sys-meta">TIME {clock}</span>
          <button
            type="button"
            className="app-page-btn app-page-btn--dark"
            onClick={() => onLaunchWorkspace('crm')}
          >
            [ LAUNCH_CRM ]
          </button>
        </div>
      </header>

      <main className="crt-desktop-workspace">
        <section className="crt-window" aria-label="Vardaan Desktop Applications">
          <div className="crt-window-titlebar">
            <span>┌─ /APPS/LAUNCHER.DIR ({products.length} MODULES)</span>
            <div className="crt-window-controls">
              <button
                type="button"
                className="crt-win-btn"
                onClick={() => onLaunchWorkspace('os')}
                title="Open OS Launcher"
              >
                □
              </button>
            </div>
          </div>
          <div className="crt-window-body">
            <div className="crt-desktop-grid">
              {products.map((item) => (
                <button
                  key={item.id}
                  type="button"
                  className="crt-app-icon"
                  onClick={() => onLaunchWorkspace(item.id)}
                >
                  <span className="crt-app-glyph">[{SHORT_CODES[item.id] ?? item.id.toUpperCase()}]</span>
                  <span className="crt-app-name">{item.name.replace('Vardaan ', '')}.app</span>
                  <span className="crt-app-desc">{item.description}</span>
                </button>
              ))}
            </div>
          </div>
        </section>

        <section className="crt-window" aria-label="Vardaan Boot Terminal">
          <div className="crt-window-titlebar">
            <span>┌─ VARDAAN_SHELL.TTY</span>
            <div className="crt-window-controls">
              <button
                type="button"
                className="crt-win-btn"
                onClick={() => runTerminalCommand('clear')}
                title="Clear terminal"
              >
                CLR
              </button>
              <button
                type="button"
                className="crt-win-btn"
                onClick={() => onLaunchWorkspace('ai')}
                title="Open AI Studio"
              >
                AI
              </button>
            </div>
          </div>

          <div className="crt-window-body">
            <div className="crt-boot-log" role="log" aria-live="polite">
              {terminalLog.map((line, index) => (
                <div
                  key={index}
                  className={
                    line.type === 'green'
                      ? 'crt-boot-line--green'
                      : line.type === 'amber'
                        ? 'crt-boot-line--amber'
                        : undefined
                  }
                >
                  {line.text}
                </div>
              ))}
            </div>

            <form className="crt-prompt-box" onSubmit={handleSubmit}>
              <span className="crt-prompt-prefix">root@vardaan:~$</span>
              <input
                type="text"
                className="crt-prompt-input"
                placeholder="open pos | run crm | ls"
                value={command}
                onChange={(e) => setCommand(e.target.value)}
                aria-label="Terminal command input"
              />
              <button type="submit" className="app-page-btn">
                EXEC
              </button>
            </form>

            <div className="crt-quick-cmds">
              {['run pos', 'run crm', 'run inventory', 'run finance', 'run hr', 'ls'].map((cmd) => (
                <button
                  key={cmd}
                  type="button"
                  className="crt-cmd-chip"
                  onClick={() => runTerminalCommand(cmd)}
                >
                  {cmd}
                </button>
              ))}
            </div>
          </div>
        </section>
      </main>

      <footer className="crt-taskbar">
        <div className="crt-taskbar-apps">
          {QUICK_PINNED.map((id) => (
            <button
              key={id}
              type="button"
              className="app-page-btn"
              onClick={() => onLaunchWorkspace(id)}
            >
              [{id.toUpperCase()}]
            </button>
          ))}
        </div>
        <span className="crt-sys-meta">LOCAL STORAGE · BROWSER SESSION · #/overview</span>
      </footer>
    </div>
  );
}
