import type { DragEvent } from 'react';
import { GripVertical, Pencil, Trash2 } from 'lucide-react';
import type { AdminOption, ContentRow, LevelRow, TopicRow } from '../lib/types';
import { blankContent, isWordOrderOption, type ContentForm } from '../utils/cms';

type RowDragProps = {
  isDragging: boolean;
  isDropTarget: boolean;
  onDragStart: (event: DragEvent<HTMLElement>) => void;
  onDragOver: (event: DragEvent<HTMLElement>) => void;
  onDrop: (event: DragEvent<HTMLElement>) => void;
  onDragEnd: () => void;
};

function RowActions({ label, onEdit, onDelete }: { label: string; onEdit: () => void; onDelete: () => void }) {
  return (
    <div className="row-actions">
      <button type="button" className="icon-action" onClick={onEdit} aria-label={`Edit ${label}`}>
        <Pencil size={15} />
      </button>
      <button type="button" className="icon-action danger" onClick={onDelete} aria-label={`Delete ${label}`}>
        <Trash2 size={15} />
      </button>
    </div>
  );
}

function TopicThumbnail({ src, name }: { src: string | null; name: string }) {
  if (!src) return <span className="topic-thumb empty">{name.slice(0, 1).toUpperCase()}</span>;
  return <img className="topic-thumb" src={src} alt={`${name} thumbnail`} />;
}

export function LevelRowItem({
  level,
  selected,
  drag,
  onSelect,
  onEdit,
  onDelete,
  showModule = false,
}: {
  level: LevelRow;
  selected: boolean;
  drag: RowDragProps;
  onSelect: () => void;
  onEdit: () => void;
  onDelete: () => void;
  showModule?: boolean;
}) {
  return (
    <article
      className={`row-card ${selected ? 'selected' : ''} ${drag.isDragging ? 'dragging' : ''} ${drag.isDropTarget ? 'drop-target' : ''}`}
      draggable
      onDragStart={drag.onDragStart}
      onDragOver={drag.onDragOver}
      onDrop={drag.onDrop}
      onDragEnd={drag.onDragEnd}
    >
      <div className="drag-handle" aria-hidden="true">
        <GripVertical size={16} />
      </div>
      <button type="button" className="row-main" onClick={onSelect}>
        {showModule && <span className="row-id">{level.module_type.replace('_', ' ')}</span>}
        <strong>{level.name}</strong>
        <span>{level.description || 'No description'}</span>
      </button>
      <RowActions label={level.name} onEdit={onEdit} onDelete={onDelete} />
    </article>
  );
}

export function TopicRowItem({
  topic,
  levelName,
  selected,
  drag,
  onSelect,
  onEdit,
  onDelete,
}: {
  topic: TopicRow;
  levelName: string;
  selected: boolean;
  drag: RowDragProps;
  onSelect: () => void;
  onEdit: () => void;
  onDelete: () => void;
}) {
  return (
    <article
      className={`row-card topic-row-card ${selected ? 'selected' : ''} ${drag.isDragging ? 'dragging' : ''} ${drag.isDropTarget ? 'drop-target' : ''}`}
      draggable
      onDragStart={drag.onDragStart}
      onDragOver={drag.onDragOver}
      onDrop={drag.onDrop}
      onDragEnd={drag.onDragEnd}
    >
      <div className="drag-handle" aria-hidden="true">
        <GripVertical size={16} />
      </div>
      <TopicThumbnail src={topic.thumbnail} name={topic.name} />
      <button type="button" className="row-main" onClick={onSelect}>
        <span className="row-id">{levelName || 'No level'}</span>
        <strong>{topic.name}</strong>
        <span>{topic.description || topic.passage_text || 'No description'}</span>
      </button>
      <RowActions label={topic.name} onEdit={onEdit} onDelete={onDelete} />
    </article>
  );
}

export function contentToForm(content: ContentRow): ContentForm {
  const wordOrderOptions = (content.options ?? [])
    .filter(isWordOrderOption)
    .sort((left, right) => left.correct_position - right.correct_position);
  const answerOptions = (content.options ?? []).filter((option): option is AdminOption => !isWordOrderOption(option));
  const ipaOption = answerOptions.find((option) => option.id === 'ipa');
  const quizOptions = answerOptions.filter((option) => option.id !== 'ipa');
  const contentType: ContentForm['contentType'] = content.content_type
    ?? (wordOrderOptions.length
      ? 'word_order'
      : ipaOption
        ? 'speaking'
        : content.pronunciation
          ? 'listening'
          : 'quiz');

  return {
    id: content.id,
    contentType,
    contentText: content.content_text,
    translation: { ...(content.translation ?? {}) },
    thumbnailUrl: content.thumbnail_url ?? '',
    imageFile: null,
    removeThumbnail: false,
    pronunciation: content.pronunciation ?? '',
    ipa: ipaOption?.text ?? '',
    options: quizOptions.length ? quizOptions.map((option) => ({ ...option })) : blankContent.options.map((option) => ({ ...option })),
    wordOrder: wordOrderOptions.length ? wordOrderOptions.map((option) => option.chunk_text) : ['', ''],
  };
}
