// Keep locale keys aligned with the API; CMS deployments build without backend source files.
export const SUPPORTED_LANGUAGES = [
  { code: 'hi', label: 'Hindi (हिंद)' },
  { code: 'ar', label: 'Saudi Arabia (عربي)', locale: 'ar-rSA' },
  { code: 'en', label: 'English (UK)', locale: 'en-rGB' },
  { code: 'en', label: 'English (US)', locale: 'en-rUS' },
  { code: 'bn', label: 'Bangla (বাংলা)' },
  { code: 'pt', label: 'Portuguese (brasileiro)', locale: 'pt-rBR' },
  { code: 'ar', label: 'Tunisia (عربي)', locale: 'ar-rTN' },
  { code: 'ar', label: 'Oman (عربي)', locale: 'ar-rOM' },
  { code: 'id', label: 'Indonesian (bahasa Indo)', locale: 'in' },
  { code: 'pt', label: 'Portuguese (português)', locale: 'pt-rPT' },
  { code: 'es', label: 'Spanish (español)' },
  { code: 'mr', label: 'Marathi (मराठी)' },
  { code: 'te', label: 'Telugu (తెలుగు)' },
  { code: 'ta', label: 'Tamil (தமிழ்)' },
  { code: 'ru', label: 'Russian (русский)' },
  { code: 'fr', label: 'French (français)' },
  { code: 'vi', label: 'Vietnamese (Tiếng Việt)' },
  { code: 'de', label: 'German (Deutsch)', locale: 'de-rDE' },
  { code: 'ko', label: 'Korean (한국인)' },
  { code: 'ja', label: 'Japanese (日本語)' },
  { code: 'tr', label: 'Turkish (Türkçe)', locale: 'tr-rTR' },
  { code: 'zh-CN', label: 'Chinese (中国人)', locale: 'zh' },
  { code: 'it', label: 'Italian (italiano)', locale: 'it-rIT' },
  { code: 'th', label: 'Thai (คนไทย)' },
  { code: 'nl', label: 'Dutch (Nederlands)', locale: 'nl-rNL' },
  { code: 'da', label: 'Danish (dansk)', locale: 'da-rDK' },
  { code: 'ga', label: 'Irish (Gaeilge)' },
  { code: 'pl', label: 'Polish (polski)' },
  { code: 'zu', label: 'Zulu' },
] as const;

export type ModuleType = 'VOICE_PRACTICE' | 'READING' | 'WORD_MASTERY' | 'ROADMAP';
export type CmsWorkspace = ModuleType;
export type CmsSection = CmsWorkspace | 'LOCK_SCREEN';
export type RoadmapContentType = 'vocabulary' | 'quiz' | 'listening' | 'speaking' | 'word_order' | 'theory';
export const CONTENT_TRANSLATION_LANGUAGES = SUPPORTED_LANGUAGES.map(
  (language) => 'locale' in language ? language.locale : language.code,
);
export type ContentTranslationLanguage = typeof CONTENT_TRANSLATION_LANGUAGES[number];
export type ContentTranslation = Partial<Record<ContentTranslationLanguage, string>>;

export type ApiResponse<T> = {
  code: number;
  message: string;
  data: T;
  pagination?: {
    current_page: number;
    total_pages: number;
    limit: number;
    total_items: number;
  };
};

export type AdminLoginDto = {
  token: string;
  expiresIn?: string;
};

export type LevelRow = {
  id: number;
  module_type: ModuleType;
  name: string;
  description: string | null;
  order_index: number;
  created_at: string;
};

export type TopicRow = {
  id: number;
  level_id: number | null;
  module_type: ModuleType;
  name: string;
  description: string | null;
  thumbnail: string | null;
  passage_text: string | null;
  order_index: number;
  created_at: string;
  updated_at: string;
};

export type AdminOption = {
  id: string;
  text: string;
  isCorrect?: boolean;
};

export type WordOrderOption = {
  chunk_text: string;
  correct_position: number;
};

export type ContentOption = AdminOption | WordOrderOption;

export type ContentRow = {
  id: number;
  topic_id: number;
  content_type: RoadmapContentType | null;
  content_text: string;
  translation: ContentTranslation | null;
  thumbnail_url: string | null;
  pronunciation: string | null;
  options: ContentOption[] | null;
  order_index: number;
  created_at: string;
};

export type LockscreenContentType = 'popup' | 'quiz';

export type LockscreenSlotRow = {
  id: number;
  slot_time: string;
  content_type: LockscreenContentType;
  title: string | null;
  description: string | null;
  image_url: string | null;
  current_quiz_id: number | null;
  quiz_slot_date: string | null;
  is_active: boolean;
  created_at: string;
  updated_at: string;
};

export type LockscreenSlotPayload = {
  contentType: LockscreenContentType;
  slotTime: string;
  isActive: boolean;
  title?: string;
  description?: string;
  imageFile?: File | null;
};

export type LevelPayload = {
  moduleType: ModuleType;
  name: string;
  description?: string | null;
};

export type TopicPayload = {
  moduleType: ModuleType;
  levelId?: number | null;
  name: string;
  description?: string | null;
  thumbnail?: string | null;
  passageText?: string | null;
  imageFile?: File | null;
};

export type ContentPayload = {
  topicId: number;
  contentType?: RoadmapContentType;
  contentText?: string;
  translation?: ContentTranslation | null;
  imageFile?: File | null;
  removeThumbnail?: boolean;
  pronunciation?: string | null;
  options?: ContentOption[] | null;
};

export type ContentTranslationPayload = {
  text?: string;
  translation?: ContentTranslation;
};

export type ContentTranslationResult = {
  translation: ContentTranslation;
  errors?: { langCode: string; error: string }[];
};

export type LevelReorderPayload = {
  module_type: ModuleType;
  items: Array<{ level_id: number; sort_order: number }>;
};

export type TopicReorderPayload = {
  module_type: ModuleType;
  items: Array<{ topic_id: number; sort_order: number }>;
};

export type ContentReorderPayload = {
  topic_id: number;
  items: Array<{ content_id: number; sort_order: number }>;
};

export type ContentImportResult = {
  imported_count: number;
  topic_ids: number[];
};
