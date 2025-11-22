
import { api } from '@/lib/api';
import type { ProjectConfig } from '@/types';

export const projectApi = {
  getProjects: async (): Promise<ProjectConfig[]> => {
    return api.get<ProjectConfig[]>('/projects');
  },

  addProject: async (path: string): Promise<ProjectConfig> => {
    return api.post<ProjectConfig>('/projects', { path });
  },

  deleteProject: async (id: string): Promise<void> => {
    return api.delete<void>(`/projects/${id}`);
  },

  scanProject: async (id: string): Promise<ProjectConfig> => {
    return api.post<ProjectConfig>(`/projects/${id}/scan`, {});
  },

  setAgentModel: async (projectId: string, agentId: string, model: string): Promise<void> => {
    return api.post<void>(`/projects/${projectId}/agents/${agentId}/model`, { model });
  },
};
