import type { ReactNode } from 'react';
import { CommandLayout, type CommandSectionNode } from '@/components/CommandLayout';
import { HomeFootLink, homeWidgets, type SimpleHomeProps } from '@/components/simple/SimpleHome';
import { COMMAND_LAYOUT_KEY } from '@/lib/command-layout';

export type { SimpleHomeProps };

/** Every calm widget, drawn the way Home's frame draws one, whether it is on by default or not. */
export function AllWidgets(props: SimpleHomeProps) {
  return (
    <>
      {homeWidgets(props).map((widget) => (
        <div key={widget.id} data-widget={widget.id}>{widget.node}</div>
      ))}
      <HomeFootLink />
    </>
  );
}

/** Home as the page draws it: the frame, a stand-in tape, the calm widgets and any extra section. */
export function HomeFrame({ extra = [], ...props }: SimpleHomeProps & { extra?: CommandSectionNode[] }) {
  const tape: CommandSectionNode = { id: 'markets-tape', node: <div data-testid="tape">tape</div> };
  return <CommandLayout sections={[tape, ...homeWidgets(props), ...extra]} />;
}

/** Save a layout on this device before the frame mounts, the way Customise does. */
export function saveLayout(order: string[], hidden: string[] = []) {
  window.localStorage.setItem(COMMAND_LAYOUT_KEY, JSON.stringify({ order, hidden, seen: [...order, ...hidden] }));
}

export const section = (id: string, node: ReactNode): CommandSectionNode => ({ id, node });

/**
 * The open Customise sheet and one of its buttons, by the name a screen reader says. Read from the
 * attributes, not by role: jsdom cannot compute styles inside the sheet (its safe-area padding).
 */
export function customiseSheet(): HTMLElement {
  // The kit Sheet is named by its heading (aria-labelledby).
  const dialogs = Array.from(document.querySelectorAll<HTMLElement>('[role="dialog"]'));
  return dialogs.find((d) => document.getElementById(d.getAttribute('aria-labelledby') ?? '')?.textContent === 'Customise Home') as HTMLElement;
}
export function sheetButton(name: string, within: ParentNode = customiseSheet()): HTMLButtonElement {
  return within.querySelector(`button[aria-label="${name}"]`) as HTMLButtonElement;
}
