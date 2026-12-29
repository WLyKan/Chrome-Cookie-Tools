import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { Check, Monitor, Moon, Palette, Sun, X } from 'lucide-react';

import { Button } from '@/components/ui/button';
import { parseColorMode, parseSkin, skins, type ColorMode, type Skin } from './appearance';

const modes = [
  { id: 'light', name: '浅色', icon: Sun },
  { id: 'dark', name: '深色', icon: Moon },
  { id: 'system', name: '跟随系统', icon: Monitor },
] as const;

export function useAppearance() {
  const [skin, setSkin] = useState(() => parseSkin(localStorage.getItem('popup-skin')));
  const [mode, setMode] = useState(() => parseColorMode(localStorage.getItem('theme')));
  const [system] = useState(() => window.matchMedia('(prefers-color-scheme: dark)'));
  const [systemDark, setSystemDark] = useState(system.matches);
  const dark = mode === 'system' ? systemDark : mode === 'dark';

  useEffect(() => {
    const refresh = () => setSystemDark(system.matches);
    system.addEventListener('change', refresh);
    return () => system.removeEventListener('change', refresh);
  }, [system]);

  useLayoutEffect(() => {
    document.documentElement.classList.toggle('dark', dark);
    document.documentElement.style.colorScheme = dark ? 'dark' : 'light';
  }, [dark]);

  function chooseSkin(next: Skin) {
    localStorage.setItem('popup-skin', next);
    setSkin(next);
  }

  function chooseMode(next: ColorMode) {
    localStorage.setItem('theme', next);
    setMode(next);
  }

  return { skin, mode, dark, chooseSkin, chooseMode };
}

type Props = ReturnType<typeof useAppearance> & { close: () => void };

export function AppearanceCenter({ skin, mode, dark, chooseSkin, chooseMode, close }: Props) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [hover, setHover] = useState<Skin>();

  useLayoutEffect(() => {
    const node = dialog.current!;
    node.showModal();
    node.querySelector<HTMLButtonElement>('.skin-option[aria-pressed=true]')?.focus();
    return () => node.close();
  }, []);

  return <dialog ref={dialog} className="appearance-center" aria-labelledby="appearance-title"
    onCancel={e => { e.preventDefault(); close(); }}
    onClick={e => { if (e.target === e.currentTarget) close(); }}>
    <div className="appearance-content">
      <div className="flex items-center gap-2">
        <Palette size={19} className="text-primary" />
        <h2 id="appearance-title" className="text-base font-semibold">外观中心</h2>
        <Button className="ml-auto" size="icon-sm" variant="ghost" aria-label="关闭外观中心" onClick={close}>
          <X />
        </Button>
      </div>
      <div className="appearance-modes" role="group" aria-label="显示模式">
        {modes.map(({ id, name, icon: Icon }) => <button key={id}
          aria-pressed={mode === id} onClick={() => chooseMode(id)}>
          <Icon size={15} />{name}
        </button>)}
      </div>
      <div className="skin-grid" role="group" aria-label="界面风格" onMouseLeave={() => setHover(undefined)}>
        {skins.map(item => <button className="skin-option" key={item.id}
          aria-pressed={skin === item.id} aria-label={item.name} aria-description={item.hint}
          onMouseEnter={() => setHover(item.id)} onFocus={() => setHover(item.id)}
          onBlur={() => setHover(undefined)}
          onClick={() => { chooseSkin(item.id); close(); }}>
          <img width={86} height={99} alt=""
            src={'/appearance/' + item.id + '-' + (dark ? 'dark' : 'light') + '.webp'} />
          <span>
            <b>{item.name}</b>
            <small>{item.english}</small>
            {item.id === 'canvas' && <em>推荐</em>}
          </span>
          {skin === item.id && <Check aria-hidden size={15} />}
        </button>)}
      </div>
      <p className="text-center text-xs text-muted-foreground">
        {skins.find(item => item.id === (hover ?? skin))?.hint}
      </p>
    </div>
  </dialog>;
}
