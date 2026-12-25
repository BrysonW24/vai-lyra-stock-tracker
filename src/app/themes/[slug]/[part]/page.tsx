import { PartPage, partParams, partTitle, type PartParams } from '../theme-page';

export const generateStaticParams = () => partParams({ all: false });
export const generateMetadata = partTitle;

/** One part of a theme, opened: What they sell, Where it could go. */
export default function Page({ params }: PartParams) {
  return PartPage({ params, all: false });
}
