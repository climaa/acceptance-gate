import type { Metadata } from 'next';
import { notFound } from 'next/navigation';

import { WorkspaceScreen } from '@/components/WorkspaceScreen';
import { pageMetadata } from '@/lib/share.ts';
import { siteTitle } from '@/lib/site.ts';
import { loadHomeView } from '../home-view';
import { loadWorkspaceParams, loadWorkspaceView } from '../workspace-view';

export async function generateStaticParams() {
  return loadWorkspaceParams();
}

export async function generateMetadata({
  params,
}: PageProps<'/[workspace]'>): Promise<Metadata> {
  const { workspace } = await params;
  const view = await loadWorkspaceView(workspace);
  const site = siteTitle((await loadHomeView()).repoName);
  if (view === null) return { title: site };

  return pageMetadata({
    path: `/${workspace}`,
    title: `${view.name} · ${site}`,
    description: `What ${view.name}'s tests, stories, scenarios and code health cover, and every gap left to file.`,
  });
}

export default async function WorkspacePage({ params }: PageProps<'/[workspace]'>) {
  const view = await loadWorkspaceView((await params).workspace);
  if (view === null) notFound();
  const refreshable = Boolean(process.env.CENSUS_REFRESH_REPO);
  return <WorkspaceScreen view={view} refreshable={refreshable} />;
}
