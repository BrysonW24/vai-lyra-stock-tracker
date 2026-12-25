'use client';

import { ChoiceList } from '@/components/ScreenKitForms';
import { floorFor, howMany, howManySends, HOW_MANY_NAME, type HowMany } from '@/components/notifications/how-many';

/**
 * The choice inside the "How many" sheet: More or Fewer, each saying what it sends. The names are the bare words:
 * the page has a "More alerts" row of its own, which opens other kinds of alert. A reader whose saved number is
 * neither also sees Your own, chosen until they pick another; it stays listed so they can go back to it before saving.
 */
export function HowManyAlerts({ floor, savedFloor, onChange }: {
  /** The floor in the form now. */
  floor: number;
  /** The floor the account has saved. */
  savedFloor: number;
  onChange: (floor: number) => void;
}) {
  const choices: HowMany[] = howMany(savedFloor) === 'own' ? ['more', 'fewer', 'own'] : ['more', 'fewer'];
  return (
    <ChoiceList<HowMany>
      mark="check"
      label="How many alerts"
      value={howMany(floor)}
      choices={choices.map((choice) => ({ value: choice, label: HOW_MANY_NAME[choice], second: howManySends(choice, savedFloor) }))}
      onChange={(choice) => onChange(floorFor(choice, savedFloor))}
    />
  );
}
