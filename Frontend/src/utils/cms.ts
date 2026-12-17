import type { AdminOption, CmsWorkspace, ContentTranslation, ModuleType, RoadmapContentType, WordOrderOption } from '../lib/types';

export type ToastType = 'success' | 'error' | 'info';
export type Toast = { type: ToastType; message: string } | null;
export type BusyKey =
  | 'login'
  | 'levels'
  | 'topics'
  | 'contents'
  | 'save-level'
  | 'save-topic'
  | 'save-content'
  | 'translate-content'
  | 'import-contents'
  | 'lockscreen-slots'
  | 'save-lockscreen-slot'
  | 'reorder'
  | 'delete';
export type CmsPage = 'levels' | 'topics' | 'contents';

export type LevelForm = {
  id?: number;
  moduleType: ModuleType;
  name: string;
  description: string;
};

export type TopicForm = {
  id?: number;
  moduleType: ModuleType;
  levelId: string;
  name: string;
  description: string;
  thumbnail: string;
  imageFile: File | null;
  passageText: string;
};

export type ContentForm = {
  id?: number;
  contentType: RoadmapContentType;
  contentText: string;
  translation: ContentTranslation;
  thumbnailUrl: string;
  imageFile: File | null;
  removeThumbnail: boolean;
  pronunciation: string;
  ipa: string;
  options: AdminOption[];
  wordOrder: string[];
};

export type LockscreenSlotForm = {
  id?: number;
  contentType: 'popup' | 'quiz';
  slotTime: string;
  isActive: boolean;
  title: string;
  description: string;
  imageUrl: string;
  imageFile: File | null;
};

export const MODULE_TYPES: ModuleType[] = ['VOICE_PRACTICE', 'READING', 'WORD_MASTERY', 'ROADMAP'];

export const MODULES: Array<{ value: CmsWorkspace; label: string; shortLabel: string; hint: string }> = [
  { value: 'VOICE_PRACTICE', label: 'Voice Practice', shortLabel: 'Voice', hint: 'Sentences & pronunciation' },
  { value: 'READING', label: 'Reading Exercises', shortLabel: 'Reading', hint: 'Passages & questions' },
  { value: 'WORD_MASTERY', label: 'Word Mastery', shortLabel: 'Words', hint: 'Vocabulary quizzes' },
  { value: 'ROADMAP', label: 'Roadmap', shortLabel: 'Roadmap', hint: 'Levels, topics & content' },
];

export const CMS_PAGES: Array<{ value: CmsPage; label: string; description: string }> = [
  { value: 'levels', label: 'Levels', description: 'Learning stages' },
  { value: 'topics', label: 'Topics', description: 'Lessons by level' },
  { value: 'contents', label: 'Contents', description: 'Sentences & questions' },
];

export const blankLevel: LevelForm = { moduleType: 'VOICE_PRACTICE', name: '', description: '' };
export const blankTopic: TopicForm = {
  moduleType: 'VOICE_PRACTICE',
  levelId: '',
  name: '',
  description: '',
  thumbnail: '',
  imageFile: null,
  passageText: '',
};
export const blankContent: ContentForm = {
  contentType: 'quiz',
  contentText: '',
  translation: {},
  thumbnailUrl: '',
  imageFile: null,
  removeThumbnail: false,
  pronunciation: '',
  ipa: '',
  options: [
    { id: 'A', text: '', isCorrect: true },
    { id: 'B', text: '', isCorrect: false },
    { id: 'C', text: '', isCorrect: false },
    { id: 'D', text: '', isCorrect: false },
  ],
  wordOrder: ['', ''],
};

export const blankLockscreenSlot: LockscreenSlotForm = {
  contentType: 'popup',
  slotTime: '',
  isActive: true,
  title: '',
  description: '',
  imageUrl: '',
  imageFile: null,
};

export function isWordOrderOption(option: unknown): option is WordOrderOption {
  return Boolean(option)
    && typeof option === 'object'
    && !Array.isArray(option)
    && typeof (option as WordOrderOption).chunk_text === 'string'
    && Number.isInteger((option as WordOrderOption).correct_position);
}

export function nullableText(value: string) {
  const trimmed = value.trim();
  return trimmed ? trimmed : null;
}

export function numberOrNull(value: string) {
  if (!value.trim()) return null;
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : null;
}

export function validateOptions(options: AdminOption[]) {
  const filled = options.filter((option) => option.id.trim() && option.text.trim());
  const ids = new Set(filled.map((option) => option.id.trim().toUpperCase()));
  if (filled.length < 2) return 'Add at least two complete answer options.';
  if (ids.size !== filled.length) return 'Each option needs a unique ID.';
  if (filled.filter((option) => option.isCorrect).length !== 1) return 'Choose exactly one correct answer.';
  return '';
}

export function moveId(rows: Array<{ id: number }>, sourceId: number, targetId: number) {
  if (sourceId === targetId) return rows.map((row) => row.id);
  const sourceIndex = rows.findIndex((row) => row.id === sourceId);
  const targetIndex = rows.findIndex((row) => row.id === targetId);
  if (sourceIndex < 0 || targetIndex < 0) return rows.map((row) => row.id);
  const next = [...rows];
  const [moved] = next.splice(sourceIndex, 1);
  next.splice(targetIndex, 0, moved);
  return next.map((row) => row.id);
}
