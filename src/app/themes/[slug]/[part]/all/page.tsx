import { PartPage, partParams, partTitle, type PartParams } from '../../theme-page';

export const generateStaticParams = () => partParams({ all: true });
export const generateMetadata = partTitle;

/** A part's longer list: every fund, every deal, every company Lyra lists. */
export default function Page({ params }: PartParams) {
  return PartPage({ params, all: true });
}
