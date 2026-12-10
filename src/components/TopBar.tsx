import type { AppView, BleStatus } from '../types/rc';

interface TopBarProps {
  activeView: AppView;
  onSelectView: (view: AppView) => void;
  bleStatus: BleStatus;
  onPrimaryBleAction: () => void;
}

export function TopBar({
  activeView,
  onSelectView,
  bleStatus,
  onPrimaryBleAction,
}: TopBarProps) {
  const isConnected = bleStatus === 'connected';
  const isBusy = bleStatus === 'scanning' || bleStatus === 'connecting';

  const navItems: Array<{ id: AppView; label: string }> = [
    { id: 'cockpit', label: 'Cockpit' },
    { id: 'stunts', label: 'Stunts' },
    { id: 'bluetooth', label: 'Bluetooth Lab' },
  ];

  return (
    <header className="sticky top-0 z-30 border-b border-slate-800/80 bg-[#080D17]/90 backdrop-blur-md">
      <div className="mx-auto flex h-14 max-w-7xl items-center justify-between gap-8 px-4 sm:px-6">
        <button
          type="button"
          onClick={() => onSelectView('cockpit')}
          className="font-display text-lg font-bold tracking-tight text-white whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[#0077FF]"
        >
          Chiron 1:41 RC
        </button>

        <nav className="flex items-center gap-6 sm:gap-8" aria-label="Primary navigation">
          {navItems.map((item) => {
            const active = activeView === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => onSelectView(item.id)}
                className={`relative py-2 text-sm font-medium transition-colors duration-150 whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[#0077FF] ${
                  active ? 'text-white' : 'text-slate-400 hover:text-slate-100'
                }`}
              >
                {item.label}
                <span
                  className={`absolute inset-x-0 bottom-0 h-0.5 rounded-full bg-[#0077FF] transition-opacity duration-150 ${
                    active ? 'opacity-100' : 'opacity-0'
                  }`}
                />
              </button>
            );
          })}
        </nav>

        <div className="shrink-0">
          <button
            type="button"
            disabled={isBusy}
            onClick={onPrimaryBleAction}
            className={`min-h-[40px] rounded-lg px-4 py-2 text-xs font-semibold tracking-wide transition-colors duration-150 whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#0077FF] disabled:opacity-60 ${
              isConnected
                ? 'border border-emerald-500/40 bg-emerald-500/15 text-emerald-300 hover:bg-emerald-500/25'
                : 'bg-[#0066FF] text-white hover:bg-[#1978FF]'
            }`}
          >
            {isBusy ? 'Pairing...' : isConnected ? 'Disconnect' : 'Pair Bugatti'}
          </button>
        </div>
      </div>
    </header>
  );
}
