import type {
  AdminLoginDto,
  ApiResponse,
  ContentPayload,
  ContentTranslationPayload,
  ContentTranslationResult,
  ContentImportResult,
  ContentReorderPayload,
  ContentRow,
  LevelPayload,
  LevelReorderPayload,
  LevelRow,
  LockscreenSlotPayload,
  LockscreenSlotRow,
  ModuleType,
  TopicPayload,
  TopicReorderPayload,
  TopicRow,
} from './types';

const API_BASE_URL = import.meta.env.VITE_API_BASE_URL ?? 'http://localhost:3000';

type RequestOptions = {
  method?: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';
  token?: string | null;
  body?: unknown;
};

export class ApiError extends Error {
  status: number;

  constructor(status: number, message: string) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
  }
}

async function request<T>(path: string, options: RequestOptions = {}): Promise<T> {
  const headers: Record<string, string> = {};
  const isFormData = options.body instanceof FormData;
  let body: BodyInit | undefined;
  if (options.body instanceof FormData) {
    body = options.body;
  } else if (options.body !== undefined) {
    body = JSON.stringify(options.body) ?? 'null';
  }

  if (options.token) {
    headers.Authorization = `Bearer ${options.token}`;
  }
  if (options.body !== undefined && !isFormData) {
    headers['Content-Type'] = 'application/json';
  }

  const response = await fetch(`${API_BASE_URL}/api/v1${path}`, {
    method: options.method ?? 'GET',
    headers,
    body,
  });

  let payload: ApiResponse<T> | null = null;
  try {
    payload = (await response.json()) as ApiResponse<T>;
  } catch {
    payload = null;
  }

  if (!response.ok) {
    const message = payload?.message || `Request failed with status ${response.status}`;
    throw new ApiError(response.status, message);
  }

  if (!payload) {
    throw new ApiError(response.status, 'Backend returned an empty response.');
  }

  return payload.data;
}

function query(params: Record<string, string | number | undefined | null>) {
  const search = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) {
    if (value !== undefined && value !== null && value !== '') {
      search.set(key, String(value));
    }
  }
  const text = search.toString();
  return text ? `?${text}` : '';
}

function topicFormData(payload: Partial<TopicPayload>) {
  const formData = new FormData();

  if (payload.moduleType) formData.append('moduleType', payload.moduleType);
  if (payload.levelId !== undefined && payload.levelId !== null) formData.append('levelId', String(payload.levelId));
  if (payload.name !== undefined) formData.append('name', payload.name);
  if (payload.description !== undefined && payload.description !== null) formData.append('description', payload.description);
  if (payload.passageText !== undefined && payload.passageText !== null) formData.append('passageText', payload.passageText);
  if (payload.imageFile) formData.append('image', payload.imageFile);

  return formData;
}

function contentFormData(payload: Partial<ContentPayload>) {
  const formData = new FormData();
  if (payload.topicId !== undefined) formData.append('topicId', String(payload.topicId));
  if (payload.contentType !== undefined) formData.append('contentType', payload.contentType);
  if (payload.contentText !== undefined) formData.append('contentText', payload.contentText);
  if (payload.translation !== undefined) {
    formData.append('translation', payload.translation ? JSON.stringify(payload.translation) : '');
  }
  if (payload.pronunciation !== undefined) formData.append('pronunciation', payload.pronunciation ?? '');
  if (payload.options !== undefined) formData.append('options', JSON.stringify(payload.options));
  if (payload.imageFile) formData.append('image', payload.imageFile);
  if (payload.removeThumbnail) formData.append('removeThumbnail', 'true');
  return formData;
}

function lockscreenSlotFormData(payload: LockscreenSlotPayload) {
  const formData = new FormData();
  formData.append('contentType', payload.contentType);
  formData.append('slotTime', payload.slotTime);
  formData.append('isActive', String(payload.isActive));
  if (payload.title !== undefined) formData.append('title', payload.title);
  if (payload.description !== undefined) formData.append('description', payload.description);
  if (payload.imageFile) formData.append('image', payload.imageFile);
  return formData;
}

export const api = {
  baseUrl: API_BASE_URL + '/api/v1',

  login(email: string, password: string) {
    return request<AdminLoginDto>('/admin/auth/login', {
      method: 'POST',
      body: { email, password },
    });
  },

  listLevels(token: string, moduleType: ModuleType) {
    return request<LevelRow[]>(`/admin/levels${query({ moduleType })}`, { token });
  },

  async listRoadmapLevels(token: string) {
    return request<LevelRow[]>(`/admin/levels${query({ moduleType: 'ROADMAP' })}`, { token });
  },

  createLevel(token: string, payload: LevelPayload) {
    return request<LevelRow>('/admin/levels', { method: 'POST', token, body: payload });
  },

  updateLevel(token: string, id: number, payload: Partial<Omit<LevelPayload, 'moduleType'>>) {
    return request<LevelRow>(`/admin/levels/update/${id}`, { method: 'PUT', token, body: payload });
  },

  reorderLevels(token: string, payload: LevelReorderPayload) {
    return request<LevelRow[]>('/admin/levels/reorder', { method: 'PATCH', token, body: payload });
  },

  async reorderRoadmapLevels(token: string, orderedLevels: LevelRow[]) {
    return request<LevelRow[]>('/admin/levels/reorder', {
      method: 'PATCH',
      token,
      body: {
        module_type: 'ROADMAP',
        items: orderedLevels.map((level, index) => ({ level_id: level.id, sort_order: index + 1 })),
      },
    });
  },

  deleteLevel(token: string, id: number) {
    return request<null>(`/admin/levels/delete/${id}`, { method: 'DELETE', token });
  },

  listTopics(token: string, moduleType: ModuleType, levelId?: number | null) {
    return request<TopicRow[]>(`/admin/topics${query({ moduleType, levelId })}`, { token });
  },

  createTopic(token: string, payload: TopicPayload) {
    return request<TopicRow>('/admin/topics', { method: 'POST', token, body: topicFormData(payload) });
  },

  updateTopic(token: string, id: number, payload: Partial<Omit<TopicPayload, 'moduleType'>>) {
    return request<TopicRow>(`/admin/topics/update/${id}`, { method: 'PUT', token, body: topicFormData(payload) });
  },

  reorderTopics(token: string, payload: TopicReorderPayload) {
    return request<TopicRow[]>('/admin/topics/reorder', { method: 'PATCH', token, body: payload });
  },

  deleteTopic(token: string, id: number) {
    return request<null>(`/admin/topics/delete/${id}`, { method: 'DELETE', token });
  },

  listContents(token: string, topicId: number) {
    return request<ContentRow[]>(`/admin/contents${query({ topicId })}`, { token });
  },

  createContent(token: string, payload: ContentPayload) {
    return request<ContentRow>('/admin/contents', { method: 'POST', token, body: contentFormData(payload) });
  },

  updateContent(token: string, id: number, payload: Partial<Omit<ContentPayload, 'topicId'>>) {
    return request<ContentRow>(`/admin/contents/update/${id}`, { method: 'PUT', token, body: contentFormData(payload) });
  },

  previewContentTranslation(token: string, text: string) {
    return request<ContentTranslationResult>('/admin/contents/translation/preview', {
      method: 'POST', token, body: { text },
    });
  },

  updateContentTranslation(token: string, id: number, payload: ContentTranslationPayload) {
    return request<ContentTranslationResult>(`/admin/contents/${id}/translation`, {
      method: 'PATCH',
      token,
      body: payload,
    });
  },

  reorderContents(token: string, payload: ContentReorderPayload) {
    return request<ContentRow[]>('/admin/contents/reorder', { method: 'PATCH', token, body: payload });
  },

  deleteContent(token: string, id: number) {
    return request<null>(`/admin/contents/delete/${id}`, { method: 'DELETE', token });
  },

  listLockscreenSlots(token: string) {
    return request<LockscreenSlotRow[]>('/admin/lockscreen-slots', { token });
  },

  createLockscreenSlot(token: string, payload: LockscreenSlotPayload) {
    return request<LockscreenSlotRow>('/admin/lockscreen-slots', {
      method: 'POST', token, body: lockscreenSlotFormData(payload),
    });
  },

  updateLockscreenSlot(token: string, id: number, payload: LockscreenSlotPayload) {
    return request<LockscreenSlotRow>(`/admin/lockscreen-slots/update/${id}`, {
      method: 'PUT', token, body: lockscreenSlotFormData(payload),
    });
  },

  deleteLockscreenSlot(token: string, id: number) {
    return request<null>(`/admin/lockscreen-slots/delete/${id}`, { method: 'DELETE', token });
  },

  importContents(token: string, moduleType: ModuleType, file: File) {
    const formData = new FormData();
    formData.append('file', file);
    return request<ContentImportResult>(`/admin/contents/import${query({ moduleType })}`, {
      method: 'POST',
      token,
      body: formData,
    });
  },
};
