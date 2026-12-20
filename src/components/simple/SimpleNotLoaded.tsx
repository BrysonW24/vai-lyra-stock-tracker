import { Notice } from '@/components/ScreenKit';
import { SimpleSection } from '@/components/simple/SimpleSection';
import { HOME_WIDGET_TILES } from '@/components/home-widget-tiles';
import { HOME_WIDGETS } from '@/lib/command-layout';

/**
 * A Home widget that was switched on while the dashboard could not be read. It draws its own header and
 * says so, never a blank: nothing here is an empty book or an empty list.
 */
export function SimpleNotLoaded({ id }: { id: string }) {
  const [icon] = HOME_WIDGET_TILES[id] ?? [];
  const title = HOME_WIDGETS[id]?.label ?? 'This card';
  if (!icon) return <Notice kind="trouble" headline={`${title} did not load.`} lines={['This is not an empty list.']} />;
  return (
    <SimpleSection title={title} icon={icon} rows>
      <Notice kind="trouble" headline={`${title} did not load.`} lines={['This is not an empty list.']} />
    </SimpleSection>
  );
}
