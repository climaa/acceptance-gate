import { HomeScreen } from '@/components/HomeScreen';
import { pageMetadata } from '@/lib/share.ts';
import { SITE_DESCRIPTION, siteTitle } from '@/lib/site.ts';
import { loadHomeView } from './home-view';

export async function generateMetadata() {
  return pageMetadata({
    path: '/',
    title: siteTitle((await loadHomeView()).repoName),
    description: SITE_DESCRIPTION,
  });
}

export default async function HomePage() {
  const view = await loadHomeView();
  // Only a local console sets it; the deployed build renders the card as measured.
  const refreshable = Boolean(process.env.CENSUS_REFRESH_REPO);

  return <HomeScreen view={view} refreshable={refreshable} />;
}
