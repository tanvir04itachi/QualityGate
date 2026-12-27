import { Item } from '@prisma/client';

export type Fields = Record<string, any>;
export type DeploymentStatus = 'Available' | 'Unavailable' | 'Removed';
export type Deployment = { environmentId: string; status: DeploymentStatus; at: string; actor: string; notes?: string };

/**
 * FR-10-03 / FR-10-06. A build carries one deployment record per environment.
 * Builds created before deployment records existed store a single environmentId and
 * count as deployed there while the build itself is Available.
 */
export function deployments(build: Item): Deployment[] {
  const d = build.data as Fields;
  if (Array.isArray(d.deployments)) return d.deployments as Deployment[];
  if (d.environmentId && build.state === 'Available') return [{ environmentId: d.environmentId, status: 'Available', at: build.createdAt.toISOString(), actor: build.authorId }];
  return [];
}

export function deployedTo(build: Item | undefined | null, environmentId: string | undefined): boolean {
  if (!build || !environmentId || build.state !== 'Available') return false;
  return deployments(build).some(x => x.environmentId === environmentId && x.status === 'Available');
}

/** Upsert the deployment record for one environment and derive the build state from all records. */
export function withDeployment(build: Item, next: Deployment) {
  const list = deployments(build).filter(x => x.environmentId !== next.environmentId);
  list.push(next);
  const state = build.state === 'Retired' ? 'Retired' : list.some(x => x.status === 'Available') ? 'Available' : 'Registered';
  const available = list.filter(x => x.status === 'Available');
  // environmentId stays the most recent available deployment for older readers.
  return { state, deployments: list, environmentId: available.length ? available[available.length - 1].environmentId : null };
}
