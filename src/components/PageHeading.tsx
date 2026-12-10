/**
 * The one main heading of a screen that draws no visible title of its own (the menu and the tab
 * already name it). Read by screen readers and heading navigation; it takes no space on the page.
 * The words are the page's tab title, so the heading, the tab and the menu say the same thing.
 */
export function PageHeading({ children }: { children: string }) {
  return <h1 className="sr-only">{children}</h1>;
}
