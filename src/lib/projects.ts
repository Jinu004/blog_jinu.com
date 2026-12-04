import { getCollection, type CollectionEntry } from 'astro:content';

export type Project = CollectionEntry<'projects'>;

/** Projects in file order (01-, 02-, ...). */
export async function getProjects(): Promise<Project[]> {
  const projects = await getCollection('projects');
  return projects.sort((a, b) => (a.filePath ?? a.id).localeCompare(b.filePath ?? b.id));
}

/** A project has its own page only once something is written in its file. */
export const hasPage = (project: Project) => (project.body ?? '').trim().length > 0;

export const projectPath = (project: Project) => `/work/${project.id}`;
